import { composerCodeBlockRanges } from "@t3tools/shared/composerCodeFence";
import { listIndentForTab, listOutdentForTab } from "./listContinuation.ts";
import { expect, it } from "vite-plus/test";
import { appendAssistantCitation, canReceiveParentCitation, subagentCitationParent } from "./assistantCitations.ts";
import { buildDocJson } from "./richTextDoc.ts";
import { collectAssistantCitations } from "@t3tools/shared/assistantCitations";
import { PROVIDER_SEND_TURN_MAX_INPUT_CHARS } from "@t3tools/contracts/chatAttachment";

const quote = {
  version: 1,
  environmentId: "t3-env",
  threadId: "child",
  messageId: "feedback",
  text: "No backfill.",
  start: 0,
  end: 12,
  prefix: "",
  suffix: "",
};
const tokens = (x) => [x, ...(x.content ?? []).flatMap(tokens)];
it("preserves the original fence and gives the parent an editable quote", () => {
  for (const draft of [
    "",
    "Please check",
    "```ts\nconst x = 1",
    "notes\n~~~~js\nconst x = 2\n~~~",
    "```ts\nconst x = 1\n```",
    "~~~\nclosed\n~~~~",
    "```\r\nx\r\n```\r",
    "An intro\n```ts\nbody\n",
  ]) {
    const next = appendAssistantCitation(draft, quote);
    expect(next).toContain(draft.split("\n").at(-1));
    const doc = tokens(buildDocJson(next, () => null));
    const original = tokens(buildDocJson(draft, () => null));
    expect(
      doc.filter((n) => n.type === "composer-citation"),
      draft,
    ).toHaveLength(1);
    expect(
      doc.filter((n) => n.type === "codeBlock"),
      draft,
    ).toEqual(original.filter((n) => n.type === "codeBlock"));
    const entries = collectAssistantCitations(next);
    expect(entries).toHaveLength(1);
    expect(entries[0].citation.threadId).toBe("child");
    expect(entries[0].citation.text).toBe(quote.text);
  }
  expect(appendAssistantCitation("z".repeat(PROVIDER_SEND_TURN_MAX_INPUT_CHARS), quote)).toBeNull();
});

const edit = (value, change) =>
  value.slice(0, change.start) + change.replacement + value.slice(change.end);

it("keeps YAML unchanged during list indentation and inserts citations outside a closed or open fence", () => {
  for (const marker of ["```", "~~~"]) {
    for (const closed of [false, true]) {
      const fenced =
        marker + "yaml\nsteps:\n  - c\n    run: echo test" + (closed ? "\n" + marker : "");
      const draft = "- b\n" + fenced;
      const indent = listIndentForTab(draft, draft.indexOf("b"), draft.indexOf("c") + 1);
      expect(indent).not.toBeNull();
      const indented = edit(draft, indent);
      expect(indented).toBe("  " + draft);
      const outdent = listOutdentForTab(indented, indented.indexOf("b"), indent.cursorAfter);
      expect(outdent).not.toBeNull();
      expect(edit(indented, outdent)).toBe(draft);
      const next = appendAssistantCitation(indented, quote);
      const rows = composerCodeBlockRanges(next);
      const entries = collectAssistantCitations(next);
      expect(rows).toHaveLength(1);
      expect(entries).toHaveLength(1);
      expect(Boolean(rows[0].open)).toBe(!closed);
      expect(next.slice(rows[0].start, rows[0].end)).toBe(fenced);
      if (closed) expect(entries[0].start).toBeGreaterThanOrEqual(rows[0].end);
      else expect(entries[0].end).toBeLessThanOrEqual(rows[0].start);
      expect(
        tokens(buildDocJson(next, () => null)).filter((n) => n.type === "composer-citation"),
      ).toHaveLength(1);
    }
  }
});

it("limits parent quotes to children whose own composer is read-only", () => {
  const shell = (creationSource, relationshipToParent, parentThreadId = "p", sideChat = false) => {
    const lineage = { parentThreadId, relationshipToParent, sideChat };
    return { source: { creationSource, lineage }, lineage, environmentId: "env", archivedAt: null, deletedAt: null, handoff: null };
  };
  const child = shell("provider", "subagent");
  expect(subagentCitationParent(child)).toEqual({environmentId: "env",threadId: "p"});
  for (const other of [
    null, shell("web","subagent"), shell("mcp","subagent"), shell("web","fork"),
    shell("web","fork","p",true), shell("provider","subagent",null),
    {...shell("web",null,null), delegatedFrom: {environmentId:"env",threadId: "p"}},
  ]) expect(subagentCitationParent(other)).toBeNull();
  const parent = shell("web",null,null);
  expect(canReceiveParentCitation(parent)).toBe(true);
  for (const invalid of [
    null, child, {...parent,deletedAt:"removed"}, {...parent,archivedAt:"archived"},
    {...parent,handoff:{state:"departing"}}, {...parent,handoff:{state:"departed"}},
  ]) expect(canReceiveParentCitation(invalid)).toBe(false);
});
