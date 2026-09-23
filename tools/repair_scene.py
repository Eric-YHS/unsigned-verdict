"""Repair baked Figma labels; derive pixel-aligned, character-only emphasis layers.
Original assets are never overwritten.

依赖: opencv-python, numpy
    pip install opencv-python numpy

需要放在 assets/ 下的原始输入（本仓库未包含，属中间产物）:
    task-intro-figma.png   Figma 导出的带占位标签原型图 (1536x962)
    bertha.png / rochester.png / doctor.png / servant.png   带透明通道的人物原图
"""
from pathlib import Path
import json
import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
source = cv2.imread(str(ASSETS / "task-intro-figma.png"))
assert source is not None
# The supplied prototype is 1536 x 962; the bottom contains placeholder UI.
assert source.shape[:2] == (962, 1536)
scene = source[:740].copy()
mask = np.zeros(scene.shape[:2], np.uint8)
# Bubble (including its pointer) and the four baked labels. All positions are
# measured in the source image, not the browser viewport.
mask[60:108, 175:335] = 255
for x0, y0, x1, y1 in [(197, 126, 322, 157), (446, 125, 687, 158),
                         (916, 121, 972, 152), (1232, 121, 1385, 153)]:
    roi = scene[y0:y1, x0:x1]
    # Only remove bright text pixels, preserving surrounding architectural detail.
    white = ((roi.min(axis=2) > 157) & (roi.max(axis=2) - roi.min(axis=2) < 54)).astype(np.uint8)*255
    white = cv2.dilate(white, np.ones((3, 3), np.uint8))
    mask[y0:y1, x0:x1] = white
clean = cv2.inpaint(scene, mask, 5, cv2.INPAINT_TELEA)
cv2.imwrite(str(ASSETS / "dossier-scene-clean.png"), clean)

# Derive alignment from the very same source portraits used in the prototype.
# A transform is estimated from image features and checked before any overlay
# is written. This avoids independently fitting a silhouette to a grid cell.
sift = cv2.SIFT_create(nfeatures=8000, contrastThreshold=0.015)
gray = cv2.cvtColor(scene, cv2.COLOR_BGR2GRAY)
scene_kp, scene_des = sift.detectAndCompute(gray, None)
matcher = cv2.BFMatcher()
report = {"scene": {"width": 1536, "height": 740}, "characters": {}}
for name in ["bertha", "rochester", "doctor", "servant"]:
    portrait = cv2.imread(str(ASSETS / f"{name}.png"), cv2.IMREAD_UNCHANGED)
    kp, des = sift.detectAndCompute(cv2.cvtColor(portrait[:,:,:3], cv2.COLOR_BGR2GRAY), portrait[:,:,3])
    matches = [m for m, n in matcher.knnMatch(des, scene_des, k=2) if m.distance < 0.70*n.distance]
    assert len(matches) >= 8, (name, "insufficient feature matches", len(matches))
    src_points = np.float32([kp[m.queryIdx].pt for m in matches])
    dst_points = np.float32([scene_kp[m.trainIdx].pt for m in matches])
    affine, inliers = cv2.estimateAffine2D(src_points, dst_points, method=cv2.RANSAC, ransacReprojThreshold=1.8)
    assert affine is not None and int(inliers.sum()) >= 7, (name, "alignment failed")
    projected = src_points @ affine[:,:2].T + affine[:,2]
    residual = np.linalg.norm(projected-dst_points, axis=1)[inliers.ravel().astype(bool)]
    assert float(np.median(residual)) < 1.5, (name, residual)
    alpha = cv2.warpAffine(portrait[:,:,3], affine, (1536, 740))
    # Keep emphasis inside the body: discard partial/halo pixels, then inset and
    # soften only the INNER boundary. A white coat remains clothing, not a mask key.
    alpha = (alpha > 235).astype(np.uint8)*255
    alpha = cv2.erode(alpha, np.ones((5,5), np.uint8))
    alpha = cv2.GaussianBlur(alpha, (5,5), 0) * (alpha > 0)
    alpha = alpha.astype(np.uint8)
    overlay = np.dstack([clean, alpha])
    cv2.imwrite(str(ASSETS / f"{name}-aligned.png"), overlay)
    cv2.imwrite(str(ASSETS / f"{name}-aligned-mask.png"), alpha)
    ys, xs = np.where(alpha > 0)
    report["characters"][name] = {"matrix": affine.tolist(), "inliers": int(inliers.sum()),
        "median_error_px": float(np.median(residual)),
        "bbox": [int(xs.min()), int(ys.min()), int(xs.max()+1), int(ys.max()+1)]}
(Path(__file__).resolve().parent / "scene-alignment.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps(report, indent=2))
