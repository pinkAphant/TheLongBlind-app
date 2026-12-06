"use client";

import { Badge, Button, Dialog, Panel } from "jaml-ui";
import { useHighwayStore } from "@/lib/store";
import { getMultiplayerClient } from "@/lib/multiplayer-client";
import { getHighwayAudio } from "@/lib/audio";
import { slotIndexToWorldZ } from "@/lib/highway";
import { BalatroSprite } from "./BalatroSprite";

export function ItemInspectorDialog() {
  const item = useHighwayStore((s) => s.selectedCardModal);
  const dollars = useHighwayStore((s) => s.dollars);
  const activeStream = useHighwayStore((s) => s.activeStream);
  const buyOrClaimItem = useHighwayStore((s) => s.buyOrClaimItem);
  const setSelectedCardModal = useHighwayStore((s) => s.setSelectedCardModal);

  const open = item !== null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setSelectedCardModal(null);
      }}
      title={item ? `Billboard #${item.slotIndex + 1} • ${item.displayName}` : "Billboard"}
      description={
        item
          ? `${activeStream} • Highway Z = ${slotIndexToWorldZ(item.slotIndex)} m • Gold Stake`
          : undefined
      }
      backLabel="Back"
      backTone="orange"
      actions={
        item ? (
          <div className="flex flex-wrap gap-2 justify-end">
            <Button
              tone="blue"
              size="sm"
              onClick={() => {
                getHighwayAudio().playCardFlip();
                getMultiplayerClient().sendSlotPing(
                  item.slotIndex,
                  `${item.displayName} (Billboard #${item.slotIndex + 1})`,
                );
              }}
            >
              Ping Slot to Room
            </Button>
            {item.cost > 0 ? (
              <Button
                tone="green"
                size="sm"
                disabled={dollars < item.cost}
                disabledReason={
                  dollars < item.cost ? `Need $${item.cost}` : undefined
                }
                onClick={() => {
                  getHighwayAudio().playCardFlip();
                  buyOrClaimItem(item, false);
                  setSelectedCardModal(null);
                }}
              >
                Buy (${item.cost})
              </Button>
            ) : null}
          </div>
        ) : undefined
      }
    >
      {item ? (
        <Panel variant="inset" className="p-4">
          <div className="flex items-center gap-4">
            <BalatroSprite
              enumKey={item.enumKey}
              category={item.category}
              rank={item.rank}
              suit={item.suit}
              edition={item.edition}
              width={86}
            />
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {item.rarity ? (
                  <Badge
                    tone={
                      item.rarity === "Legendary"
                        ? "purple"
                        : item.rarity === "Rare"
                          ? "red"
                          : item.rarity === "Uncommon"
                            ? "green"
                            : "blue"
                    }
                    size="sm"
                  >
                    {item.rarity}
                  </Badge>
                ) : (
                  <Badge tone="blue" size="sm">
                    {item.category}
                  </Badge>
                )}

                {item.edition !== "None" ? (
                  <Badge tone="purple" size="sm">
                    {item.edition}
                  </Badge>
                ) : null}

                {item.isEternal ? (
                  <Badge tone="purple" size="sm">
                    ETERNAL
                  </Badge>
                ) : null}
                {item.isPerishable ? (
                  <Badge tone="blue" size="sm">
                    PERISHABLE
                  </Badge>
                ) : null}
                {item.isRental ? (
                  <Badge tone="orange" size="sm">
                    RENTAL ($1)
                  </Badge>
                ) : null}
                {item.isJamlMatch ? (
                  <Badge tone="orange" size="sm">
                    JAML MATCH
                  </Badge>
                ) : null}
              </div>

              <p className="text-sm opacity-90 font-mono">{item.subtitle}</p>
              <p className="text-xs opacity-70 font-mono">
                Ante 1 Gold Stake • Slot Index {item.slotIndex} (Milepost{" "}
                {(slotIndexToWorldZ(item.slotIndex) / 1000).toFixed(2)} km)
              </p>
            </div>
          </div>
        </Panel>
      ) : null}
    </Dialog>
  );
}
