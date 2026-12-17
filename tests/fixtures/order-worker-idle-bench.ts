import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store, CommerceService } from "./runtime";
import { MockPaymentProvider, MockWhatsAppProvider } from "./providers";
import { HmacVerifier } from "../../server/adapters/providers";
import { createOrderWorkerCadence } from "../../server/domain/worker-cadence";

const fixture = Object.fromEntries(Array.from({ length: 2500 }, (_,i) => ["synthetic:"+i, "x".repeat(1024)]));
const results = [];
for (let repeat = 0; repeat < 3; repeat++) {
  for (const mode of (repeat % 2 ? ["candidate","baseline"] : ["baseline","candidate"])) {
    const dir = mkdtempSync(join(tmpdir(), "3l-queue-bench-"));
    const store = new Store(join(dir,"synthetic.sqlite"));
    try {
      // Add fictional historical state only. No orders, outbox events or PII.
      store.write(s => Object.assign(s.events, fixture));
      const original = store.write.bind(store);
      if (mode === "baseline") store.write = (fn) => original(fn);
      const service = new CommerceService(store, new MockWhatsAppProvider(),
        new MockPaymentProvider(new HmacVerifier("synthetic-worker-test-secret"), () => undefined));
      const cadence = createOrderWorkerCadence(mode === "candidate" ? "1500" : undefined);
      for (let warm = 0; warm < 8; warm++) await service.drain();
      const rev = store.revision;
      const before = process.cpuUsage();
      let drains = 0;
      for (let i = 0; i < 300; i++) {
        if (!cadence.tryStart(i * 300, store.revision)) continue;
        await service.drain();
        drains++;
      }
      const cpu = process.cpuUsage(before);
      results.push({ mode, drains, writes: store.revision - rev, cpuMs:(cpu.user + cpu.system)/1000 });
    } finally {
      store.close();
      rmSync(dir,{recursive:true,force:true});
    }
  }
}
console.log(JSON.stringify({virtualTicks:300,syntheticHistoryBytes:Buffer.byteLength(JSON.stringify(fixture)),results},null,2));
