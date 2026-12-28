import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
const take = (filename, from, to) => {
  const src = readFileSync(filename,"utf8");
  const start=src.indexOf(from);
  const end=src.indexOf(to,start+from.length);
  assert(start>0 && end>start,filename);
  return src.slice(start,end);
};
const nitro="apps/mobile-nitro/src/features/thread/";
const insertion=take(nitro+"Composer.tsx","export async function insertComposerCitation(","function insertLocalCitation(").replace("export ","");
const html=take(nitro+"HtmlRender.tsx","async (text) => {\n                  const inserted","\n              : undefined");
const fn = (src,context) => runInNewContext(stripTypeScriptTypes('('+src+')'),context,{timeout:500});
for (const [choice,ready,full,expectWrite] of [[0,true,false,""],[1,false,false,""],[1,true,true,""],[2,true,false,"child"],[1,true,false,"parent"]]) {
  const menu=Promise.withResolvers();
  const writes=[];
  let returned=false,back=0;
  const api={
    mNow:s=>s,msg:s=>s,showAlert:()=>menu.promise,
    draftKeyOf:ref=>ref.key, hasQueuedDictationSend:()=>false,
    environmentThreadShells:{quietThreadShellAtom:v=>v},appAtomRegistry:{get:v=>v},
    subagentCitationParent:()=>({key:"parent"}),isProviderNativeSubagentThread:()=>false,
    readEnvironmentScope:()=>true,AuthOrchestrationOperateScope:"write",canReceiveParentCitation:()=>true,
    composerDraftsReadyAtom:ready,globalVoiceSession:{getSnapshot:()=>({})},
    readComposerDraft:()=>({text:"draft"}),appendAssistantCitation:()=>full?null:"draft with quote",
    queueComposerDraft:ref=>writes.push(ref.key),insertLocalCitation:k=>{writes.push(k);return true},
  };
  const insertComposerCitation=fn(insertion,api);
  const handle=fn(html,{insertComposerCitation,params:{key:"child",citeItemId:"item"},htmlRenderCitation:()=>({}),navigation:{isFocused:()=>true,goBack:()=>back++}});
  const result=handle("text").then(ok=>{returned=true;return ok});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(returned,false);assert.equal(back,0);assert.deepEqual(writes,[]);
  menu.resolve(choice);
  assert.equal(await result,Boolean(expectWrite));
  assert.equal(back,expectWrite?1:0);assert.deepEqual(writes,expectWrite?[expectWrite]:[]);
}

const prior=process.env.PICKER_BASE;
if(prior) {
  const { execFileSync }=await import("node:child_process");
  const incoming=(f)=>execFileSync("git",["show",prior+":apps/mobile/src/features/"+f],{encoding:"utf8"});
  const old= incoming("files/AttachmentFileScreen.tsx");
  const open=old.indexOf("(text) => {",old.indexOf("onCite={"));
  const onCite=old.slice(open,old.indexOf("\n            : undefined",open));
  const frame=incoming("threads/HtmlRenderWebView.tsx");
  const guard=frame.indexOf("if (selected.length");
  const button=frame.slice(frame.lastIndexOf("onPress={",guard)+9,frame.indexOf("}}",frame.indexOf("setSelected(",guard))+1);
  assert.match(button,/props\.onCite/);
  let offered=false,selection="passage",writes=0;
  const oldCite=fn(onCite,{environmentId:"env",threadId:"child",params:{citeItemId:"item"},citeDraft:"child",htmlRenderCitation:()=>({}),
    readOnly:false,saving:false,pendingSendOwnerKey:null,chooseCitation:()=>{offered=true},insertComposerCitation:()=>{writes++;return true}});
  const press=fn(button,{selected:selection,ASSISTANT_CITATION_MAX_TEXT_LENGTH:1000,props:{onCite:oldCite},setSelected:v=>selection=v});
  press();
  assert.equal(offered,true);assert.equal(writes,0);assert.equal(selection,"");
  console.log("Reproduced on",prior,"the old attachment cleared the selection before a choice with zero writes.");
}
const mobile="apps/mobile/src/features/";
const source=(file)=>readFileSync(mobile+file,"utf8");
const hook=source("threads/useParentCitation.ts").split("export function useParentCitation")[1];
const entry=source("files/AttachmentFileScreen.tsx");
const start=entry.indexOf("(text, onInserted) => {",entry.indexOf("onCite={"));
const finish=entry.indexOf("\n            : undefined",start);
assert(start>=0&&finish>start);
const attached=entry.slice(start,finish);
const web=source("threads/HtmlRenderWebView.tsx");
const startPress=web.indexOf("if (selected.length");
const press=web.slice(web.lastIndexOf("onPress={",startPress)+9,web.indexOf("}}",web.indexOf("setSelected(",startPress))+1);
assert.match(press,/^[(][)] => \{/);
assert.match(source("files/AttachmentDocumentBody.tsx"),/onCite=\{props.onCite\}/);
const feed=source("threads/ThreadFeed.tsx");
const detail=source("threads/ThreadDetailScreen.tsx");
const through=feed.slice(feed.indexOf("((text, onInserted)",feed.indexOf("<ThreadHtmlRender")),feed.indexOf("\n        }",feed.indexOf("<ThreadHtmlRender")));
const directAction=detail.split("const citeHere = useStableCallback(")[1].split("const handleCiteAssistantText")[0].trim().replace(/,?\s*\);$/,"");
const detailAction=detail.split("const handleCiteAssistantText = useStableCallback(")[1].split("const handleUseArtifactTemplate")[0].trim().replace(/,?\s*\);$/,"");
const cases=[
  ["local","local"],["local-failed",""],["cancel",""],["parent","parent"],["parent-readonly","parent"],["here","child"],["busy",""],["over-limit",""],["permission-lost",""],["full-local",""],["new-selection","parent"],
];
let tested=0;
for(const surface of ["attachment","inline"]){
 for (const [mode,expectWrite] of cases.concat(surface==="attachment"?[["prior-edit",""],["pending",""],["saving",""]]:[["changed-inline-draft",""]])){
  let cleared=0,back=0,menu,writes=[],current="selected";
  const direct=mode==="local"||mode==="local-failed";
  const allowLocal=mode!=="parent-readonly";
  const voiceInputAtom={},composerDraftsLoadedAtom={};
  const liveVoice={};
  const gt=s=>s[0];
  const Dialog={alert:()=>{},choose:(_title,choices)=>{menu=choices;return Promise.resolve()}};
  const api={
    voiceInputAtom,composerDraftsLoadedAtom,gt,Dialog,useGT:()=>gt,useStableCallback:f=>f,
    subagentCitationParent:()=>direct?null:({environmentId:"env",threadId:"parent"}),
    useQuietThreadShellSelector:()=>!direct,useEnvironmentScope:()=>true,
    scopedThreadKey:()=>"parent",AuthOrchestrationOperateScope:"operate",
    readEnvironmentScope:()=>mode!=="permission-lost",canReceiveParentCitation:()=>true,
    environmentThreadShells:{quietThreadShellAtom:x=>x},appAtomRegistry:{get:x=>x===voiceInputAtom?{session:{getSnapshot:()=>liveVoice}}:true},
    getComposerDraftSnapshot:()=>({text:"old draft"}),appendAssistantCitation:()=>mode==="over-limit"?null:"appended",
    setComposerDraftText:key=>writes.push(key),htmlRenderCitation:(_ref,_id,text)=>({text}),
  };
  const {cite}=fn("function useParentCitation"+hook,api)({});
  const insert=()=>{if(mode==="local-failed"||mode==="full-local")return false; writes.push(direct?"local":"child");return true;};
  let ended=false;
  const props={composerDraftKey:"edit"};
  const citeHere=fn(directAction,{...api,props,canCiteAssistantText:allowLocal,insertComposerCitation:insert,composerEditorRef:{current:null}});
  const onCite=surface==="attachment"?fn(attached,{
    ...api,edit:{runId:"run"},threadKey:"child",citeDraft:"edit",environmentId:"env",threadId:"child",params:{citeItemId:"quote"},
    getQueuedRunEdit:()=>ended?undefined:{runId:"run"},isQueuedRunEditSaving:()=>mode==="saving",
    handleBack:()=>back++,canCiteHere:allowLocal,cite,insertComposerCitation:insert,
  }):fn(through,{props:{onCiteAssistantText:fn(detailAction,{props,cite,canCiteAssistantText:allowLocal,citeHere})},
    entry:{itemId:"quote"},htmlRenderCitation:api.htmlRenderCitation});
  const click=fn(press,{selected:current,ASSISTANT_CITATION_MAX_TEXT_LENGTH:1000,props:{onCite},setSelected:value=>{
    current=typeof value==="function"?value(current):value;
    if(current==="")cleared++;
  }});
  click();
  await new Promise(resolve=>setImmediate(resolve));
  if(!direct){
    assert.equal(current,"selected",mode);assert.equal(cleared,0);assert.equal(back,0);assert.deepEqual(writes,[]);
    assert.equal(menu.length,allowLocal?2:1);
    if(mode==="new-selection")current="more recent selection";
    if(mode==="busy")liveVoice.ownerKey="parent";
    if(mode==="pending")liveVoice.pendingSendOwnerKey="edit";
    if(mode==="prior-edit")ended=true;
    if(mode==="changed-inline-draft")props.composerDraftKey="replacement";
    if(mode!=="cancel")menu.find(x=>x.text===(["here","prior-edit","pending","saving","full-local","changed-inline-draft"].includes(mode)?"Cite in this chat":"Cite in parent chat")).onPress();
  }
  const title=surface+" "+mode;
  assert.deepEqual(writes,expectWrite?[expectWrite]:[],title);
  assert.equal(back,surface==="attachment"&&["child","local"].includes(expectWrite)?1:0,title);
  assert.equal(current,mode==="new-selection"?"more recent selection":expectWrite?"":"selected",title);
  assert.equal(cleared,expectWrite&&mode!=="new-selection"?1:0,title);
  tested++;
 }
}
console.log("Passed",tested,"attachment and inline HTML cases, plus five Nitro cases with the actual callbacks and mocked platform controls.");
