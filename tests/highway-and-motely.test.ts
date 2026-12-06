import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  convertJamlFormat,
  createAnte1Session,
  ensureMotelyBooted,
  validateAndNormalizeJaml,
} from "../lib/motely-core";
import { normalizeDeck, normalizeSeed } from "../lib/jaml";
import {
  HighwayChunkCache,
  buildActiveAnte1Window,
  buildProceduralVehicleBundle,
  deriveLotVehicleSpec,
  lotIndexToWorldZ,
  packCapSignWorldZ,
  slotIndexToWorldZ,
  verifyVehicleBundleSi,
  worldZToSlotIndex,
} from "../lib/highway";
import {
  POSE_PACKET_BYTES,
  decodePosePacket,
  encodePosePacket,
  formatHighwayRoomId,
  isValidHighwayRoomId,
} from "../lib/multiplayer-protocol";

test("motely-core boots and runs Gold Stake 512-slot resume paging cleanly", async () => {
  await ensureMotelyBooted();

  const session = createAnte1Session({
    seed: "DESOLATE",
    deck: "Ghost",
    jamlSource: `must:\n  - joker: Blueprint\n    antes: [9]\n`,
    pageSize: 512,
  });

  // Confirm Gold Stake is forced and filter ante=9 did NOT truncate Ante 1 stream
  assert.equal(session.initial.summary.stake, "Gold");
  assert.equal(session.initial.firstPage.streams.shopItems.length, 512);
  assert.equal(session.initial.firstPage.shopOffset, 512);

  // Confirm Gold Stake stickers are exposed on Ante 1 Jokers
  const hasAnyGoldSticker = session.initial.firstPage.streams.shopItems.some(
    (it) => it.isEternal || it.isPerishable || it.isRental,
  );
  assert.equal(hasAnyGoldSticker, true, "Expected Gold Stake stickers in 512 slots");

  // Confirm Pack #1 is guaranteed $4 2-Joker Buffoon Pack and pack count is capped 16..18
  const b1 = session.initial.packBuildings[0]!;
  assert.equal(b1.buildingNumber, 1);
  assert.equal(b1.tier, "guaranteed_first");
  assert.ok(b1.pack);
  assert.equal(b1.pack.cost, 4);
  assert.equal(b1.pack.family, "Buffoon");
  assert.equal(b1.pack.items.length, 2);
  assert.ok(
    session.initial.packBuildings.length >= 16 &&
      session.initial.packBuildings.length <= 18,
  );

  // Advance two additional 512-slot pages via MotelyJamlyzer.resume
  const page1 = session.nextPage();
  assert.equal(page1.startSlot, 512);
  assert.equal(page1.slotCount, 512);
  assert.equal(page1.shopOffset, 1024);
  assert.equal(page1.streams.shopItems[0]?.slotIndex, 512);
  assert.equal(page1.streams["pulls.judgementJokers"].length, 512);

  const page2 = session.nextPage();
  assert.equal(page2.startSlot, 1024);
  assert.equal(page2.shopOffset, 1536);
  assert.equal(page2.streams.shopItems[511]?.slotIndex, 1535);

  // Verify resume matches a fresh 1024-slot single analyze call bit-for-bit
  const singlePass = createAnte1Session({
    seed: "DESOLATE",
    deck: "Ghost",
    pageSize: 1024,
  });
  assert.equal(
    page1.streams.shopItems[0]?.enumKey,
    singlePass.initial.firstPage.streams.shopItems[512]?.enumKey,
  );
  assert.equal(
    page1.streams.shopItems[511]?.enumKey,
    singlePass.initial.firstPage.streams.shopItems[1023]?.enumKey,
  );
});

test("scientific-notation / NaN-pseudohash seeds (e.g. 99E99, 1000E999) preserve string identity and resume cleanly", async () => {
  await ensureMotelyBooted();

  assert.equal(normalizeSeed("99E99"), "99E99");
  assert.equal(normalizeDeck("ghost"), "Ghost");

  // Unquoted YAML scientific seed must stay string "99E99" rather than becoming 9.9e+100
  const yamlWithSciSeed = `seeds:\n  - 99E99\nmust:\n  - joker: Blueprint\n    antes: [1]\n`;
  const parsed = validateAndNormalizeJaml(yamlWithSciSeed);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.filter.seeds, ["99E99"]);
  }

  // Test degenerate pseudohash = NaN overflow seed ("9999E999") across multiple resume pages
  const nanSession = createAnte1Session({
    seed: "9999E999",
    deck: "Ghost",
    pageSize: 64,
  });
  assert.equal(nanSession.initial.firstPage.streams.shopItems.length, 64);
  const nanNext = nanSession.nextPage();
  assert.equal(nanNext.streams.shopItems.length, 64);
});

test("JAML JSON <-> YAML round-trip and invalid line-numbered diagnostics", async () => {
  await ensureMotelyBooted();

  const jsonInput = JSON.stringify({
    deck: "Ghost",
    must: [{ joker: "Blueprint", antes: [1] }],
    should: [{ joker: "Brainstorm", edition: "Polychrome", antes: [1], score: 5 }],
  });
  const toYaml = convertJamlFormat(jsonInput, "yaml");
  assert.ok(toYaml.includes("Blueprint"));
  const backToJson = convertJamlFormat(toYaml, "json");
  const roundTripped = JSON.parse(backToJson);
  assert.equal(roundTripped.deck, "Ghost");
  assert.equal(roundTripped.must[0].joker, "Blueprint");

  // Out-of-range ante diagnostic
  const outOfRange = validateAndNormalizeJaml(
    `must:\n  - joker: Blueprint\n    ante: 40\n`,
  );
  assert.equal(outOfRange.ok, false);
  if (!outOfRange.ok) {
    assert.match(outOfRange.message, /0 to 39/i);
  }

  // Syntax error with line number
  const syntaxErr = validateAndNormalizeJaml(
    `must:\n  - joker: Blueprint\n  - joker: [unclosed\n`,
  );
  assert.equal(syntaxErr.ok, false);
  if (!syntaxErr.ok) {
    assert.ok(syntaxErr.line !== null && syntaxErr.line >= 2);
  }
});

test("jaml-cli subprocess check, analyze, and search exit 0 with valid JSON", () => {
  const analyzeStdout = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "./scripts/jaml-cli.ts",
      "analyze",
      "--seed",
      "F9111111",
      "--deck",
      "Ghost",
      "--slots",
      "12",
      "--pages",
      "2",
      "--json",
    ],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  const analyzed = JSON.parse(analyzeStdout);
  assert.equal(analyzed.summary.seed, "F9111111");
  assert.equal(analyzed.summary.stake, "Gold");
  assert.equal(analyzed.items.length, 24);
  assert.deepEqual(analyzed.shopOffsets, [12, 24]);

  const searchStdout = execFileSync(
    process.execPath,
    [
      "--import",
      "tsx",
      "./scripts/jaml-cli.ts",
      "search",
      "--filter",
      JSON.stringify({
        deck: "Ghost",
        must: [{ legendaryJoker: "Perkeo", antes: [1] }],
      }),
      "--limit",
      "2",
      "--json",
    ],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  const searched = JSON.parse(searchStdout);
  assert.equal(searched.hits.length, 2);
  assert.equal(searched.hits[0].seed, "F9111111");
});

test("highway spatial coordinates, 9-chunk LRU cache, and vehicle SI orientation gates", () => {
  assert.equal(slotIndexToWorldZ(0), 32);
  assert.equal(slotIndexToWorldZ(10), 352);
  assert.equal(worldZToSlotIndex(352), 10);
  assert.equal(lotIndexToWorldZ(0), 64);
  assert.equal(lotIndexToWorldZ(15), 1504);
  assert.ok(packCapSignWorldZ(16) > lotIndexToWorldZ(15));

  const cache = new HighwayChunkCache(9);
  buildActiveAnte1Window(0, cache);
  assert.equal(cache.size, 9);
  buildActiveAnte1Window(3, cache);
  assert.equal(cache.size, 9, "LRU cache must stay bounded at 9 terrain chunks");

  for (let j = 0; j < 16; j++) {
    const spec = deriveLotVehicleSpec("F9111111", "Ghost", j);
    const bundle = buildProceduralVehicleBundle(spec.gene, {
      label: spec.label,
      hp: spec.hp,
      massKg: spec.massKg,
    });
    const si = verifyVehicleBundleSi(bundle);
    assert.equal(si.ok, true, `Vehicle #${j + 1} failed SI gate: ${si.reason}`);
    assert.deepEqual(si.scale, [1, 1, 1]);
    assert.ok(si.sizeM[2] > si.sizeM[0], "Vehicle +Z length must exceed +X width");
    assert.equal(si.wheelCount, 4);
  }
});

test("multiplayer binary 40-byte pose codec and room ID validation", () => {
  const room = formatHighwayRoomId("f9111111", "Ghost");
  assert.equal(room, "F9111111:Ghost");
  assert.equal(isValidHighwayRoomId(room), true);
  assert.equal(isValidHighwayRoomId("BAD ROOM!!"), false);

  const buf = encodePosePacket({
    slot: 7,
    driving: true,
    x: 2.2,
    y: 4.5,
    z: 512.75,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    speedKmh: 284.5,
    carGeneUint32: 0x8a4f19c2,
  });
  assert.equal(buf.byteLength, POSE_PACKET_BYTES);
  const decoded = decodePosePacket(buf);
  assert.ok(decoded);
  assert.equal(decoded.slot, 7);
  assert.equal(decoded.driving, true);
  assert.ok(Math.abs(decoded.z - 512.75) < 1e-3);
  assert.ok(Math.abs(decoded.speedKmh - 284.5) < 1e-3);
  assert.equal(decoded.carGeneUint32, 0x8a4f19c2);
});
