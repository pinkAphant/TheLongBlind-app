"use client";

import { useMemo } from "react";
import { Badge, Button, Dialog, Panel } from "jaml-ui";
import { useHighwayStore } from "@/lib/store";
import { deriveLotVehicleSpec, lotIndexToWorldZ } from "@/lib/highway";
import { getMultiplayerClient } from "@/lib/multiplayer-client";
import { getHighwayAudio } from "@/lib/audio";
import { BalatroSprite } from "./BalatroSprite";

export function LotInspectorDialog() {
  const lot = useHighwayStore((s) => s.selectedLotModal);
  const seed = useHighwayStore((s) => s.seed);
  const deck = useHighwayStore((s) => s.deck);
  const buyOrClaimItem = useHighwayStore((s) => s.buyOrClaimItem);
  const setSelectedLotModal = useHighwayStore((s) => s.setSelectedLotModal);

  const carSpec = useMemo(() => {
    if (!lot) return null;
    return deriveLotVehicleSpec(seed, deck, lot.lotIndex);
  }, [lot, seed, deck]);

  const open = lot !== null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setSelectedLotModal(null);
      }}
      title={
        lot
          ? `Shop #${lot.buildingNumber} • ${lot.pack?.displayName ?? lot.tierLabel}`
          : "Booster Pack Lot"
      }
      description={
        lot
          ? `${lot.tierLabel} • Highway Z = ${lotIndexToWorldZ(lot.lotIndex)} m • ${lot.statusBadge}`
          : undefined
      }
      backLabel="Back"
      backTone="orange"
      actions={
        lot ? (
          <div className="flex flex-wrap gap-2 justify-end">
            <Button
              tone="blue"
              size="sm"
              onClick={() => {
                getHighwayAudio().playBoosterOpen();
                const approxSlot = Math.round(lotIndexToWorldZ(lot.lotIndex) / 32);
                getMultiplayerClient().sendSlotPing(
                  approxSlot,
                  `Shop #${lot.buildingNumber}: ${lot.pack?.displayName ?? lot.tierLabel}`,
                );
              }}
            >
              Ping Building to Room
            </Button>
          </div>
        ) : undefined
      }
    >
      {lot ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              tone={
                lot.tier === "guaranteed_first" || lot.tier === "normal_ante1"
                  ? "green"
                  : lot.tier === "hieroglyph"
                    ? "orange"
                    : lot.tier === "petroglyph"
                      ? "purple"
                      : "blue"
              }
              size="sm"
            >
              {lot.tierLabel}
            </Badge>
            <Badge tone="orange" size="sm">
              {lot.statusBadge}
            </Badge>
            {lot.pack ? (
              <Badge tone="blue" size="sm">
                ${lot.pack.cost} • {lot.pack.items.length} CARDS
              </Badge>
            ) : null}
          </div>

          {lot.pack ? (
            <Panel variant="inset" className="p-3">
              <div className="flex items-start gap-3 mb-3">
                <BalatroSprite
                  kind="booster"
                  enumKey={lot.pack.packEnumKey}
                  width={54}
                />
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-sm">
                    {lot.pack.displayName} Offerings (Gold Stake)
                  </div>
                  <div className="opacity-75 font-mono">
                    Click any card below to claim into your highway Joker tray.
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {lot.pack.items.map((card, idx) => (
                  <div
                    key={`${card.enumKey}-${idx}`}
                    className="rounded border border-white/15 bg-black/35 p-2.5 flex flex-col items-center text-center gap-1.5"
                  >
                    <BalatroSprite
                      enumKey={card.enumKey}
                      category={card.category}
                      rank={card.rank}
                      suit={card.suit}
                      edition={card.edition}
                      width={60}
                    />
                    <div className="text-xs font-semibold leading-tight">
                      {card.displayName}
                    </div>
                    <div className="flex flex-wrap justify-center gap-1">
                      {card.edition !== "None" ? (
                        <Badge tone="purple" size="sm">
                          {card.edition}
                        </Badge>
                      ) : null}
                      {card.isEternal ? (
                        <Badge tone="purple" size="sm">
                          ETERNAL
                        </Badge>
                      ) : null}
                      {card.isPerishable ? (
                        <Badge tone="blue" size="sm">
                          PERISHABLE
                        </Badge>
                      ) : null}
                      {card.isRental ? (
                        <Badge tone="orange" size="sm">
                          RENTAL
                        </Badge>
                      ) : null}
                    </div>
                    <Button
                      tone="green"
                      size="xs"
                      onClick={() => {
                        getHighwayAudio().playCardFlip();
                        buyOrClaimItem(card, true);
                      }}
                    >
                      Claim Card
                    </Button>
                  </div>
                ))}
              </div>
            </Panel>
          ) : (
            <Panel variant="inset" className="p-3 text-xs font-mono space-y-1.5">
              <div className="font-semibold text-amber-300">
                Petroglyph Vault Bay #{lot.buildingNumber} (shop_pack1[{lot.lotIndex}])
              </div>
              <p className="opacity-80">
                Ante 1 caps at 16 Booster Packs (4 Normal + 6 Hieroglyph + 6 Petroglyph).
                motely-wasm@32.3.0 currently emits packCount(1) === 4; this bay lights up
                automatically when upstream emits shop_pack1[10..15].
              </p>
            </Panel>
          )}

          {carSpec ? (
            <Panel variant="inset" className="p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <div>
                  <div className="font-semibold text-sky-300">
                    Parked Lot Vehicle: {carSpec.label}
                  </div>
                  <div className="opacity-75">
                    Gene {carSpec.geneHex} • {carSpec.hp} HP • {carSpec.massKg} kg • Walk up &amp; press [F] to board
                  </div>
                </div>
                <Badge tone="blue" size="sm">
                  [F] BOARD OUTSIDE
                </Badge>
              </div>
            </Panel>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
