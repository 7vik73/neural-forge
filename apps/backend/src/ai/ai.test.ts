import {afterEach,expect,it,vi} from 'vitest';
import {WorkflowAI} from './ai.js';
const clients:WorkflowAI[]=[];
afterEach(async()=>{for(const ai of clients.splice(0))await ai.onModuleDestroy();vi.restoreAllMocks();});
function client(){const ai=new WorkflowAI({connection:{findUniqueOrThrow:async()=>({status:'connected'})}} as any);clients.push(ai);return ai;}
it('requires an explicit available model instead of silently selecting a fallback',async()=>{
 const ai=client();await expect(ai.validateChoice({provider:'gemini',connectionId:'key'})).rejects.toThrow('Choose an available');
 vi.spyOn(ai,'models').mockResolvedValue([{name:'available-model'}]);
 await expect(ai.validateChoice({provider:'gemini',connectionId:'key',model:'unavailable'})).rejects.toThrow('unavailable');
});
it('preserves plain summarization and classification actions after removing workflow generation',async()=>{
 const ai=client();const chat=vi.spyOn(ai,'chat').mockResolvedValue({text:'Meeting Friday.',provider:'gemini',model:'fixture',durationMs:1});
 expect(await ai.process('summarize','Meeting Friday. Prepare the designs.',{})).toMatchObject({text:'Meeting Friday.'});
 expect(chat.mock.calls[0]?.[1]).toContain('Meeting Friday');
 chat.mockResolvedValueOnce({text:'{"label":"important"}',provider:'gemini',model:'fixture',durationMs:1});
 expect(await ai.process('classify','Invoice due',{labels:'important,other'})).toMatchObject({label:'important'});
});
