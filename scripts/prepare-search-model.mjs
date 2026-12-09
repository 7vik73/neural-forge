// Downloads happen at installation/build time; the running application never downloads models.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
const revision='751bff37182d3f1213fa05d7196b954e230abad9';
const model='Xenova/all-MiniLM-L6-v2';
const root=resolve(process.env.SEARCH_MODEL_DIR||'.local/search-models',model);
const files=['config.json','tokenizer.json','tokenizer_config.json','special_tokens_map.json','onnx/model_quantized.onnx'];
let manifest;try{manifest=JSON.parse(await readFile(resolve(root,'manifest.json'),'utf8'));}catch{}
const hashes={};
for(const file of files){
 const path=resolve(root,file);let data;
 try{data=await readFile(path);if(manifest?.revision!==revision||manifest.hashes[file]!==createHash('sha256').update(data).digest('hex'))data=undefined;}catch{}
 if(!data){const response=await fetch(`https://huggingface.co/${model}/resolve/${revision}/${file}`,{signal:AbortSignal.timeout(180000)});if(!response.ok)throw new Error(`Search model download failed: ${file} HTTP ${response.status}`);data=Buffer.from(await response.arrayBuffer());await mkdir(dirname(path),{recursive:true});await writeFile(path,data);}
 hashes[file]=createHash('sha256').update(data).digest('hex');
}
await writeFile(resolve(root,'manifest.json'),JSON.stringify({model,revision,hashes},null,2));
console.log('Pinned local search model ready.');
