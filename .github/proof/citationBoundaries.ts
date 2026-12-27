import {expect,it} from "vite-plus/test";
import {appendAssistantCitation} from "./assistantCitations.ts";
import {buildDocJson} from "./richTextDoc.ts";
import {collectAssistantCitations} from "@t3tools/shared/assistantCitations";
import {PROVIDER_SEND_TURN_MAX_INPUT_CHARS} from "@t3tools/contracts/chatAttachment";

const quote = { version:1, environmentId:"t3-env", threadId:"child", messageId:"feedback", text:"No backfill.", start:0, end:12, prefix:"", suffix:"" };
const tokens=(x)=>[x,...(x.content??[]).flatMap(tokens)];
it("preserves the original fence and gives the parent an editable quote",()=>{
  for (const draft of ["", "Please check", "```ts\nconst x = 1", "notes\n~~~~js\nconst x = 2\n~~~", "```ts\nconst x = 1\n```", "~~~\nclosed\n~~~~", "```\r\nx\r\n```\r", "An intro\n```ts\nbody\n"]) {
    const next=appendAssistantCitation(draft,quote);
    expect(next).toContain(draft.split("\n").at(-1));
    const doc=tokens(buildDocJson(next,()=>null));
    const original=tokens(buildDocJson(draft,()=>null));
    expect(doc.filter(n=>n.type==="composer-citation"),draft).toHaveLength(1);
    expect(doc.filter(n=>n.type==="codeBlock"),draft).toEqual(original.filter(n=>n.type==="codeBlock"));
    const entries=collectAssistantCitations(next);
    expect(entries).toHaveLength(1);
    expect(entries[0].citation.threadId).toBe("child");
    expect(entries[0].citation.text).toBe(quote.text);
  }
  expect(appendAssistantCitation("z".repeat(PROVIDER_SEND_TURN_MAX_INPUT_CHARS),quote)).toBeNull();
});
