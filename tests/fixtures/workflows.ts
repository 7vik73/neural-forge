import {createNode} from '@forge/connectors';
import {constant,ref,type WorkflowDefinition,type WorkflowNode} from '@forge/contracts';
const chain=(nodes:WorkflowNode[]):WorkflowDefinition=>({schemaVersion:1,settings:{timezone:'UTC',maxItems:1000},nodes,edges:nodes.slice(1).map((node,i)=>({id:'e'+i,source:nodes[i]!.id,target:node.id,sourcePort:'out',targetPort:'in'}))});
const summary=createNode('ai.summarize','summary');summary.inputs={text:ref('$input','text')};
const save=createNode('files.create','save');save.inputs={path:constant('summary.txt'),text:ref('summary','text')};
const loop=createNode('logic.foreach','loop');loop.inputs={items:ref('$input','items')};
// Test fixtures only. The application exposes no template catalog.
export const exampleWorkflows=[{id:'text-file',definition:chain([createNode('trigger.manual','start'),summary,save])},{id:'csv-classify',definition:chain([createNode('trigger.manual','start'),loop])}];
