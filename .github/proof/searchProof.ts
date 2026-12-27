
import { writeFileSync as writeReviewProof } from "node:fs";
it.effect("exports real SQLite search results for the browser proof", () =>
  Effect.gen(function* () {
    const conversations = [["Use Orchid as the release name.","I’ll use Orchid in the release notes."],["Keep the Orchid migration reversible.","The Orchid migration can roll back without losing data."],["Which checks did I request for Orchid?","The unit suite and a smoke test."]];
    yield* createProject(projectId);
    const ids = conversations.map((_, i) => RunId.make("release-run-"+i));
    yield* commit([thread(threadId, projectId), ...ids.map((id,i) => run(threadId, id, i+1))]);
    const projection = yield* ProjectionStore.ProjectionStoreV2;
    yield* putItems(conversations.flatMap(([question,answer],i)=>[
      {...item("release-user-"+i,i*2+1,question,"user_message"),runId:ids[i]},
      {...item("release-assistant-"+i,i*2+2,answer),runId:ids[i]},
    ]));
    const pages = {};
    for (const onlyUser of ("PROOF_PHASE" === "after" ? [false, true] : [false])) {
      for (const query of ["Orchid", "smoke"]) {
        const input = {threadId, query,...(onlyUser ? { userMessagesOnly:true } : {})};
        const first = yield* projection.searchThread(input);
        const total = query === "Orchid" ? (onlyUser ? 3 : 5) : (onlyUser ? 0 : 1);
        assert.equal(first.totalMatches,total);
        pages[query+"-"+onlyUser] = [first];
        for (let index=1;index<total;index++){
          const result=yield* projection.searchThread({...input,index});
          pages[query+"-"+onlyUser].push(result);
        }
        console.log("SQLite results",query,{onlyUser,total,first:first.match?.entryId});
      }
    }
    writeReviewProof("../web/src/components/reviewFindProof.json",JSON.stringify({conversations,pages},null,2));
  }).pipe(Effect.provide(layerTest.pipe(
    Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix:"t3-find-proof-" })),
    Layer.provideMerge(NodeServices.layer),
  ))),
);
