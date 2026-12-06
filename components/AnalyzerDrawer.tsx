"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Cycle,
  Dialog,
  JimboBackground,
  Panel,
  Select,
  Switch,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  TextField,
} from "jaml-ui";
import {
  JAML_VOCAB,
  normalizeDeck,
  normalizeSeed,
  type JamlFormat,
  type MotelyDeckName,
  type MotelyJokerName,
} from "@/lib/jaml";
import {
  ANTE1_STREAM_OPTIONS,
  type Ante1StreamId,
  type SeedSearchHit,
  type SeedSearchMode,
} from "@/lib/highway-types";
import { useHighwayStore } from "@/lib/store";
import { getMotelyClient } from "@/lib/motely-client";
import { searchProgressSignal } from "@/lib/signals";
import { getHighwayAudio } from "@/lib/audio";
import { BalatroSprite } from "./BalatroSprite";

const DECK_OPTIONS = JAML_VOCAB.decks.map((d) => ({
  value: d,
  label: `${d} Deck`,
}));

const SEARCH_MODES: readonly { value: SeedSearchMode; label: string }[] = [
  { value: "sequential", label: "Sequential" },
  { value: "random", label: "Random" },
  { value: "keyword", label: "Keyword" },
  { value: "aesthetic", label: "Aesthetic" },
];

export function AnalyzerDrawer() {
  const analyzerOpen = useHighwayStore((s) => s.analyzerOpen);
  const seed = useHighwayStore((s) => s.seed);
  const deck = useHighwayStore((s) => s.deck);
  const jamlText = useHighwayStore((s) => s.jamlText);
  const jamlFormat = useHighwayStore((s) => s.jamlFormat);
  const jamlError = useHighwayStore((s) => s.jamlError);
  const summary = useHighwayStore((s) => s.summary);
  const packBuildings = useHighwayStore((s) => s.packBuildings);

  const setAnalyzerOpen = useHighwayStore((s) => s.setAnalyzerOpen);
  const setJamlText = useHighwayStore((s) => s.setJamlText);
  const setJamlError = useHighwayStore((s) => s.setJamlError);
  const setRunConfig = useHighwayStore((s) => s.setRunConfig);
  const setSelectedLotModal = useHighwayStore((s) => s.setSelectedLotModal);

  const [draftJaml, setDraftJaml] = useState(jamlText);
  const [quickJoker, setQuickJoker] = useState<MotelyJokerName>("Blueprint");
  const [searchMode, setSearchMode] = useState<SeedSearchMode>("sequential");
  const [keywordsInput, setKeywordsInput] = useState("JIMBO,BALATRO");
  const [hits, setHits] = useState<SeedSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setDraftJaml(jamlText);
  }, [jamlText]);

  useEffect(() => {
    const client = getMotelyClient();
    const unsubHit = client.onSearchHit((hit) => {
      setHits((prev) =>
        prev.some((p) => p.seed === hit.seed) ? prev : [...prev, hit],
      );
    });
    const unsubDone = client.onSearchDone((info) => {
      setSearching(false);
      setProgressText(
        `Finished: ${info.hits.length} hit(s) across ${info.totalSeedsSearched.toLocaleString()} seeds (${info.elapsedMs} ms)`,
      );
    });
    const unsubProg = searchProgressSignal.subscribe((p) => {
      if (!p) return;
      setSearching(p.running);
      if (p.running) {
        setProgressText(
          `Scanning ${p.searchedSeeds.toLocaleString()} seeds (${p.seedsPerMs.toFixed(1)}k/s) • ${p.matchingSeeds} hits`,
        );
      }
    });
    return () => {
      unsubHit();
      unsubDone();
      unsubProg();
    };
  }, []);

  const jokerSelectItems = useMemo(
    () =>
      JAML_VOCAB.jokers.map((j) => ({
        value: j,
        label: j,
      })),
    [],
  );

  const handleApplyJaml = async () => {
    const client = getMotelyClient();
    const checked = await client.checkJaml(draftJaml);
    if (!checked.ok) {
      const lineStr = checked.line !== null && checked.line !== undefined ? `Line ${checked.line}: ` : "";
      setJamlError(`${lineStr}${checked.message ?? "Invalid JAML"}`);
      return;
    }
    setJamlError(null);
    setJamlText(draftJaml, checked.format ?? jamlFormat);
    await client.updateJamlFilter(draftJaml);
    getHighwayAudio().playCardFlip();
  };

  const handleToggleFormat = async (target: JamlFormat) => {
    if (target === jamlFormat) return;
    const res = await getMotelyClient().convertJaml(draftJaml, target);
    if (!res.ok || res.output === undefined) {
      const lineStr = res.line !== null && res.line !== undefined ? `Line ${res.line}: ` : "";
      setJamlError(`${lineStr}${res.message ?? "Cannot convert invalid JAML"}`);
      return;
    }
    setJamlError(null);
    setDraftJaml(res.output);
    setJamlText(res.output, target);
  };

  const handleInsertQuickClause = async () => {
    const client = getMotelyClient();
    const asJson = await client.convertJaml(draftJaml, "json");
    let obj: Record<string, unknown> = {};
    if (asJson.ok && asJson.output) {
      try {
        obj = JSON.parse(asJson.output) as Record<string, unknown>;
      } catch {
        obj = {};
      }
    }
    const mustArr = Array.isArray(obj.must) ? [...obj.must] : [];
    mustArr.push({ joker: quickJoker, antes: [1] });
    const nextJson = JSON.stringify({ ...obj, must: mustArr }, null, 2);
    if (jamlFormat === "yaml") {
      const yamlRes = await client.convertJaml(nextJson, "yaml");
      if (yamlRes.ok && yamlRes.output) {
        setDraftJaml(yamlRes.output);
        return;
      }
    }
    setDraftJaml(nextJson);
  };

  const handleStartSearch = async () => {
    const client = getMotelyClient();
    const checked = await client.checkJaml(draftJaml);
    if (!checked.ok) {
      const lineStr = checked.line !== null && checked.line !== undefined ? `Line ${checked.line}: ` : "";
      setJamlError(`${lineStr}${checked.message ?? "Invalid JAML"}`);
      return;
    }
    setJamlError(null);
    setHits([]);
    setSearching(true);
    try {
      await client.startSeedSearch({
        jamlSource: draftJaml,
        deckOverride: deck,
        mode: searchMode,
        keywords:
          searchMode === "keyword"
            ? keywordsInput
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
        limit: 16,
      });
    } catch (err) {
      setSearching(false);
      setJamlError(err instanceof Error ? err.message : String(err));
    }
  };

  const warpToSeed = (targetSeed: string) => {
    const clean = normalizeSeed(targetSeed);
    setRunConfig({ seed: clean, deck, slot: 0 });
    const url = new URL(window.location.href);
    url.searchParams.set("seed", clean);
    url.searchParams.set("deck", deck);
    url.searchParams.delete("slot");
    window.history.pushState(null, "", url.toString());
    getHighwayAudio().playBoosterOpen();
  };

  if (!analyzerOpen) return null;

  return (
    <div className="fixed top-3 right-3 bottom-24 w-[min(94vw,460px)] z-30 pointer-events-auto flex flex-col">
      <Panel
        title="JAML Filter & Ante 1 Seed Engine"
        className="h-full overflow-y-auto p-3.5 space-y-3"
      >
        <Tabs defaultValue="jaml" tone="blue" size="sm">
          <TabList aria-label="Analyzer Sections">
            <Tab value="jaml">JAML Filter</Tab>
            <Tab value="ante1">Ante 1 Overview</Tab>
            <Tab value="search">Seed Search</Tab>
          </TabList>

          <TabPanel value="jaml" className="pt-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Cycle<JamlFormat>
                label="Format"
                options={[
                  { value: "yaml", label: "YAML" },
                  { value: "json", label: "JSON" },
                ]}
                value={jamlFormat}
                onValueChange={handleToggleFormat}
                tone="purple"
                pips={false}
              />
              <Button tone="green" size="sm" onClick={handleApplyJaml}>
                Validate &amp; Highlight
              </Button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="jaml-editor-textarea"
                className="text-xs font-semibold uppercase tracking-wider opacity-85 block"
              >
                JAML Document ({jamlFormat.toUpperCase()})
              </label>
              <textarea
                id="jaml-editor-textarea"
                value={draftJaml}
                onChange={(e) => setDraftJaml(e.target.value)}
                rows={9}
                spellCheck={false}
                aria-invalid={jamlError ? "true" : "false"}
                aria-describedby={
                  jamlError ? "jaml-editor-error" : "jaml-editor-help"
                }
                className={`j-input font-mono text-xs leading-relaxed resize-y ${
                  jamlError ? "border-red-500" : ""
                }`}
                data-mono="true"
                data-invalid={jamlError ? "" : undefined}
              />
              {jamlError ? (
                <div
                  id="jaml-editor-error"
                  role="alert"
                  className="j-field__error rounded border border-red-400/60 bg-red-950/70 px-2.5 py-1.5 text-xs font-mono text-red-200"
                >
                  {jamlError}
                </div>
              ) : (
                <div
                  id="jaml-editor-help"
                  className="j-field__description text-[11px] font-mono opacity-75"
                >
                  Validated with motely-wasm JamlConfigLoader.check + Errors.last()
                </div>
              )}
            </div>

            <Panel variant="inset" className="p-2.5 space-y-2">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Select<MotelyJokerName>
                    label="Quick Add Ante 1 Must Joker"
                    items={jokerSelectItems}
                    value={quickJoker}
                    onValueChange={(v) => {
                      if (v) setQuickJoker(v);
                    }}
                  />
                </div>
                <Button tone="blue" size="sm" onClick={handleInsertQuickClause}>
                  + Add Clause
                </Button>
              </div>
            </Panel>

            <div className="flex items-center justify-between pt-1">
              <Switch
                label="Mute Highway Audio"
                checked={muted}
                onCheckedChange={(next) => {
                  setMuted(next);
                  getHighwayAudio().setMuted(next);
                }}
              />
              <Button
                tone="orange"
                size="xs"
                onClick={() => setAnalyzerOpen(false)}
              >
                Close [Tab]
              </Button>
            </div>
          </TabPanel>

          <TabPanel value="ante1" className="pt-3 space-y-3">
            {summary ? (
              <Panel variant="inset" className="p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <Badge tone="orange" size="sm">
                    {summary.seed} • {summary.deck} • GOLD STAKE
                  </Badge>
                  <Badge tone="green" size="sm">
                    {packBuildings.length} BUILDINGS MAX
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="flex items-center gap-2 rounded bg-black/35 p-2">
                    <BalatroSprite
                      kind="boss"
                      enumKey={summary.bossEnumKey}
                      width={38}
                    />
                    <div className="text-xs">
                      <div className="opacity-65 font-mono">BOSS BLIND</div>
                      <div className="font-semibold">{summary.bossDisplayName}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 rounded bg-black/35 p-2">
                    <BalatroSprite
                      kind="voucher"
                      enumKey={summary.voucherEnumKey}
                      width={36}
                    />
                    <div className="text-xs">
                      <div className="opacity-65 font-mono">ANTE 1 VOUCHER</div>
                      <div className="font-semibold">
                        {summary.voucherDisplayName}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 rounded bg-black/35 p-2">
                    <BalatroSprite
                      kind="tag"
                      enumKey={summary.smallBlindTagEnumKey}
                      width={34}
                    />
                    <div className="text-xs">
                      <div className="opacity-65 font-mono">SMALL TAG</div>
                      <div className="font-semibold">
                        {summary.smallBlindTagDisplayName}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 rounded bg-black/35 p-2">
                    <BalatroSprite
                      kind="tag"
                      enumKey={summary.bigBlindTagEnumKey}
                      width={34}
                    />
                    <div className="text-xs">
                      <div className="opacity-65 font-mono">BIG TAG</div>
                      <div className="font-semibold">
                        {summary.bigBlindTagDisplayName}
                      </div>
                    </div>
                  </div>
                </div>

                {summary.legendaryOrderSummary.length > 0 ? (
                  <div className="text-xs font-mono opacity-85 pt-1">
                    Soul Order: {summary.legendaryOrderSummary.join(" → ")}
                  </div>
                ) : null}
              </Panel>
            ) : null}

            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
              <div className="text-xs font-mono uppercase opacity-75">
                Right-Shoulder Pack Buildings (1..{packBuildings.length}, then Open Desert)
              </div>
              {packBuildings.map((b) => (
                <div
                  key={b.buildingNumber}
                  className="rounded border border-white/10 bg-black/35 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">
                      Shop #{b.buildingNumber}: {b.pack?.displayName ?? "Vault Bay"}
                    </div>
                    <div className="font-mono text-[11px] opacity-70 truncate">
                      {b.tierLabel}
                    </div>
                  </div>
                  <Button
                    tone={b.isJamlMatch ? "orange" : "blue"}
                    size="xs"
                    onClick={() => setSelectedLotModal(b)}
                  >
                    Open
                  </Button>
                </div>
              ))}
            </div>
          </TabPanel>

          <TabPanel value="search" className="pt-3 space-y-3">
            <Cycle<SeedSearchMode>
              label="Search Provider"
              options={SEARCH_MODES}
              value={searchMode}
              onValueChange={setSearchMode}
              tone="blue"
            />

            {searchMode === "keyword" ? (
              <TextField
                label="Keywords (CSV)"
                mono
                value={keywordsInput}
                onChange={(e) => setKeywordsInput(e.target.value)}
              />
            ) : null}

            <div className="flex items-center gap-2">
              {!searching ? (
                <Button tone="green" size="sm" block onClick={handleStartSearch}>
                  Search Matching Seeds
                </Button>
              ) : (
                <Button
                  tone="red"
                  size="sm"
                  block
                  onClick={() => getMotelyClient().cancelSeedSearch()}
                >
                  Stop Search
                </Button>
              )}
            </div>

            {progressText ? (
              <div className="text-xs font-mono opacity-85">{progressText}</div>
            ) : null}

            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {hits.map((h) => (
                <div
                  key={h.seed}
                  className="rounded border border-white/15 bg-black/40 px-3 py-2 flex items-center justify-between text-xs font-mono"
                >
                  <div>
                    <span className="font-bold text-amber-300">{h.seed}</span>
                    <span className="opacity-70 ml-2">score {h.score}</span>
                  </div>
                  <Button
                    tone="orange"
                    size="xs"
                    onClick={() => warpToSeed(h.seed)}
                  >
                    Drive Highway →
                  </Button>
                </div>
              ))}
            </div>
          </TabPanel>
        </Tabs>
      </Panel>
    </div>
  );
}

export function LaunchSetupDialog() {
  const open = useHighwayStore((s) => s.launchDialogOpen);
  const seed = useHighwayStore((s) => s.seed);
  const deck = useHighwayStore((s) => s.deck);
  const activeStream = useHighwayStore((s) => s.activeStream);
  const character = useHighwayStore((s) => s.character);
  const playerHandle = useHighwayStore((s) => s.playerHandle);

  const setLaunchDialogOpen = useHighwayStore((s) => s.setLaunchDialogOpen);
  const setRunConfig = useHighwayStore((s) => s.setRunConfig);
  const setCharacter = useHighwayStore((s) => s.setCharacter);
  const setPlayerHandle = useHighwayStore((s) => s.setPlayerHandle);

  const [seedInput, setSeedInput] = useState(seed);
  const [deckInput, setDeckInput] = useState<MotelyDeckName>(deck);
  const [slotInput, setSlotInput] = useState("0");
  const [streamInput, setStreamInput] = useState<Ante1StreamId>(activeStream);
  const [handleInput, setHandleInput] = useState(playerHandle);

  useEffect(() => {
    if (open) {
      setSeedInput(seed);
      setDeckInput(deck);
      setStreamInput(activeStream);
      setHandleInput(playerHandle);
    }
  }, [open, seed, deck, activeStream, playerHandle]);

  const streamItems = useMemo(
    () =>
      ANTE1_STREAM_OPTIONS.map((o) => ({
        value: o.id,
        label: `${o.group}: ${o.label}`,
      })),
    [],
  );

  const handleLaunch = () => {
    const cleanSeed = normalizeSeed(seedInput);
    const cleanDeck = normalizeDeck(deckInput);
    const parsedSlot = Math.max(0, Number.parseInt(slotInput, 10) || 0);
    setPlayerHandle(handleInput.trim() || "JIMBO");
    setRunConfig({
      seed: cleanSeed,
      deck: cleanDeck,
      slot: parsedSlot,
      stream: streamInput,
    });
    const url = new URL(window.location.href);
    url.searchParams.set("seed", cleanSeed);
    url.searchParams.set("deck", cleanDeck);
    if (parsedSlot > 0) url.searchParams.set("slot", String(parsedSlot));
    else url.searchParams.delete("slot");
    url.searchParams.set("stream", streamInput);
    window.history.pushState(null, "", url.toString());
    getHighwayAudio().unlock();
    getHighwayAudio().playBoosterOpen();
    setLaunchDialogOpen(false);
  };

  const handleRandomSeed = () => {
    const alphabet = "123456789ABCDEFGHIJKLMNPQRSTUVWXYZ";
    const arr = new Uint8Array(8);
    crypto.getRandomValues(arr);
    const next = Array.from(arr, (b) => alphabet[b % alphabet.length]).join("");
    setSeedInput(next);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={setLaunchDialogOpen}
      title="The Long Blind • Ante 1 Highway Setup"
      description="Enter any Balatro seed & deck to cruise its Gold-Stake Ante 1 stream with live multiplayer drivers."
      backLabel="Back"
      backTone="orange"
      actions={
        <div className="flex flex-wrap gap-2 justify-end">
          <Button tone="blue" size="sm" onClick={handleRandomSeed}>
            Random Seed
          </Button>
          <Button tone="green" size="md" onClick={handleLaunch}>
            Enter Highway (+Z)
          </Button>
        </div>
      }
    >
      <div className="relative rounded overflow-hidden p-3 space-y-3">
        <div className="absolute inset-0 opacity-20 pointer-events-none -z-10">
          <JimboBackground />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField
            label="Seed (1–8 chars)"
            mono
            maxLength={8}
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value.toUpperCase())}
            description='Preserves string seeds such as "99E99"'
          />
          <TextField
            label="Starting Billboard Slot"
            mono
            type="number"
            min={0}
            value={slotInput}
            onChange={(e) => setSlotInput(e.target.value)}
            description="0 = Highway Start; 48 = Slot #49"
          />
        </div>

        <Cycle<MotelyDeckName>
          label="Deck"
          options={DECK_OPTIONS}
          value={deckInput}
          onValueChange={setDeckInput}
          tone="red"
          pips={false}
        />

        <Select<Ante1StreamId>
          label="Left-Shoulder Stream"
          items={streamItems}
          value={streamInput}
          onValueChange={(v) => {
            if (v) setStreamInput(v);
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <TextField
            label="Multiplayer Driver Handle"
            mono
            maxLength={16}
            value={handleInput}
            onChange={(e) => setHandleInput(e.target.value)}
          />
          <Cycle<"blueprint" | "brainstorm">
            label="Driver Avatar"
            options={[
              { value: "blueprint", label: "Blueprint Joker" },
              { value: "brainstorm", label: "Brainstorm Joker" },
            ]}
            value={character}
            onValueChange={setCharacter}
            tone="blue"
            pips={false}
          />
        </div>
      </div>
    </Dialog>
  );
}
