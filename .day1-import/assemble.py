from pathlib import Path
import re,base64,hashlib,json,subprocess,shutil,runpy,os
root=Path.cwd(); staging=Path(os.environ['STAGING_DIR']); prototype=Path(os.environ['PROTOTYPE_DIR']); src=prototype/'day 1书房'
assert subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()=='92f2a806305df1e337691cbfa8db3d9ec0b0d13b'
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=prototype,text=True).strip()=='75db09b247547051eec55db208d90e52b6f49859'
dest=root/'integrations/day1-study-source';shutil.copytree(src,dest/'scene');shutil.copyfile(prototype/'styles.css',dest/'styles.css')
html=(src/'study.html').read_text();arts={}
for cls,mime,name,filename,sha in [
 ('scene-art','image/jpeg','room.jpg','day1-study-scene-source.jpg','785fa4d0b925115ea2665ccb52ee4574c6ad5a07f1b29a638b78d0c7c3292a25'),
 ('character-emphasis emphasis-bertha','image/png','bertha-source.png','day1-study-bertha-source.png','199b0e9f4d53c74a7bde50c31a0a36d387bedaf71e8273e4609515cd30bb563a')]:
 match=re.search(r'<img[^>]*class="'+re.escape(cls)+r'"[^>]*src="data:'+re.escape(mime)+r';base64,([^"]+)"',html);assert match,cls
 data=base64.b64decode(match[1],validate=True);assert hashlib.sha256(data).hexdigest()==sha
 out=dest/'assets'/filename;out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(data)
 if name=='room.jpg':
  out=root/'public/assets/study/room.jpg';out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(data)
 arts[name]={'sha256':sha,'bytes':len(data)}
(dest/'PROVENANCE.json').write_text(json.dumps({'repository':'Eric-YHS/unsigned-verdict','branch':'day1-study','commit':'75db09b247547051eec55db208d90e52b6f49859','original_subtree':'day 1书房','recovered_assets':arts,'note':'Original files untouched. Production adapter lives in public/study.mjs. room.jpg recovered byte-for-byte from original study.html; third-person Bertha layer retained as source only to preserve the first-person game.'},ensure_ascii=False,indent=2)+'\n')
data=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import{readFileSync}from'node:fs';import{runInNewContext}from'node:vm';const c={window:{}};runInNewContext(readFileSync(process.argv[1],'utf8'),c,{timeout:100});console.log(JSON.stringify(c.window))",str(src/'study-script.js')],text=True))
(root/'server/study-content.mjs').write_text('''/** Authored fictional documents from day1-study@75db09b, kept server-side.
 * Full documents appear only on an eligible preview or after collection.
 * They are in-story artifacts, not real historical/legal guidance. */
export const STUDY_DOCUMENT_EDITION = 'day1-study-v1';
export const STUDY_DOCUMENTS = '''+json.dumps({{'marriage':'marriage-copy','letter':'father-letter'}[lead['id']]:lead['doc'] for lead in data['STUDY_EVIDENCE'][0]['leads']},ensure_ascii=False,indent=2)+''';
export function documentText(doc) {
  return [doc.title, doc.meta, ...doc.body.map(p => (p.text || '') + (p.mark || '') + (p.after || '')), doc.sign].filter(Boolean).join('\\n\\n');
}
''')
public={'hotspots':data['STUDY_HOTSPOTS'],'targets':data['STUDY_TARGETS'],'opening':data['STUDY_OPENING'],'credit':data['STUDY_CREDIT']}
for x in public['hotspots']:
 if 'evidence' in x:x['objectId']={'marriage':'marriage-copy','letter':'father-letter'}[x.pop('evidence')]
for t in public['targets']:t['objectId']={'marriage':'marriage-copy','letter':'father-letter'}[t.pop('id')]
(root/'public/study-data.mjs').write_text('/** Day1 author text; document bodies stay on the server. */\nexport const STUDY = '+json.dumps(public,ensure_ascii=False,indent=2)+';\n')
for name,out in {'study.mjs':'public/study.mjs','study.css':'public/study.css','day1-study.test.mjs':'tests/day1-study.test.mjs','day1_study.py':'tests/e2e/day1_study.py','DAY1_STUDY_REVIEW.md':'docs/DAY1_STUDY_REVIEW.md'}.items():
 shutil.copyfile(staging/name,root/out)
for script in ['repair-server.py','repair-client.py','repair-tests.py']:runpy.run_path(str(staging/script),run_name='__main__')
# Verify the runtime and existing-test adaptations equal the locally reviewed
# and tested bytes; don't silently publish a different remote reconstruction.
expected={
 'public/app.mjs':'a79d665fdd87e6feaa24b4acf3ac4de5aec17ee94705d638b7c717d1608907b4',
 'public/study.mjs':'d3dd037c8fd2c85d577755fbe5da0687506e125620e5e5d2deb59ad4e3cb8b2f',
 'public/study.css':'edc51d9ed7be652d1f51584369426c70f663fbc3dcbf1aabb495adc718359169',
 'public/study-data.mjs':'9e55aea383287415af57c04e3b2a4995abfcebafdfd5994ea6c9278a3df4a4a9',
 'server/study-content.mjs':'e23c64d37b811b8436a0f30dd12b475b5f82d6ad1d3d214de1e1e88bf958eab9',
 'server/content.mjs':'4fb7c99ea2e4f4c2c9b57ab3dc20f5e371a11a732267d9e5b22645a6b9c0ae1c',
 'server/engine.mjs':'7a203b64f715d10e69e3dde09d14306f547bfe47c5e339c50baa9b4d31be96a7',
 'server/http.mjs':'a6cbed98f4485a2512e7ea7b7db5c604bba727ce8bc0450d4806da287417368d',
 'server/save-schema.mjs':'a0aa1370b973b928d102e61be0bd767bf6280b80f2d63e83afbcfae732cb1f9c',
 'public/index.html':'987b7b5dacb2649c96ccc46e3a053b982368abc6e532cd495aaf0d684a247cef',
 'shared/catalog.mjs':'cd61c6f7b1fe66fe1e29f09dbf1db32183b61f44c2fe6f1b4eff713e35fac94a',
 'tests/e2e/animation.py':'2547f17e86bd50013bcbf71df3b46821b3ec6baad9a226209b4c171eef6cf926',
 'tests/e2e/smoke.py':'1529079e819d1d36065719a94f2c0542cd85e6278adeacc04cdc1110aa89d42e',
 'tests/e2e/stage_review.py':'ca9f856b262a82cd286517e6756dbb4632acbafb2246bb587f75787991e0cda6',
 'tests/day1-study.test.mjs':'0a754390c8da2ccbfe5a27654980c394c01ad879f84384b06082b96175a45768',
 '.github/workflows/ci.yml':'3b5b4710af8279e1a91d95d81bf98015e913b0d42618be3f08f835ba2029e9e4'
}
for path,sha in expected.items():
 actual=hashlib.sha256((root/path).read_bytes()).hexdigest();assert actual==sha,(path,actual,sha)
print('Local-reviewed runtime and original author source verified')
