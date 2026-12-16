import assert from "node:assert/strict";
import test from "node:test";
import { createOrderWorkerCadence } from "../../server/domain/worker-cadence";
import { Store, CommerceService } from "../fixtures/runtime";
import { MockPaymentProvider, MockWhatsAppProvider } from "../fixtures/providers";
import { HmacVerifier } from "../../server/adapters/providers";

test("worker fallback leaves the 300 ms cadence when opt-in is absent or invalid", () => {
  for (const setting of [undefined, "0", "120000"]) {
    const cadence = createOrderWorkerCadence(setting);
    assert.equal(cadence.tryStart(0, 1), true);
    assert.equal(cadence.tryStart(300, 1), true);
  }
});

test("idle worker still sweeps time-based work; new commits restore fast polling", () => {
  const cadence = createOrderWorkerCadence("1500");
  assert.equal(cadence.tryStart(0, 1), true);
  for (const ms of [300, 600, 900, 1200]) {
    assert.equal(cadence.tryStart(ms, 1), false);
  }
  assert.equal(cadence.tryStart(1500, 1), true);
  assert.equal(cadence.tryStart(1800, 2), true);
  assert.equal(cadence.tryStart(2100, 2), false);
  cadence.retrySoon();
  assert.equal(cadence.tryStart(2400, 2), true);
  const restarted = createOrderWorkerCadence("1500");
  assert.equal(restarted.tryStart(0, 2), true);
});

test("real idle drain on disposable SQLite does not rewrite its state", async () => {
  const store = new Store(":memory:");
  try {
    const service = new CommerceService(
      store,
      new MockWhatsAppProvider(),
      new MockPaymentProvider(new HmacVerifier("synthetic-worker-test-secret"), () => undefined),
    );
    const before = store.read();
    const revision = store.revision;
    await service.drain();
    assert.equal(store.revision, revision);
    assert.deepEqual(store.read(), before);
    store.write(s => { s.events["synthetic:write"] = "resolved"; });
    assert.equal(store.revision, revision + 1);
  } finally {
    store.close();
  }
});
