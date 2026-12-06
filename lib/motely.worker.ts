/// <reference lib="webworker" />
import {
  CancellationToken,
  convertJamlFormat,
  createAnte1Session,
  ensureMotelyBooted,
  runMotelySeedSearch,
  validateAndNormalizeJaml,
  type Ante1Session,
} from "./motely-core";
import type { JamlFormat, MotelyDeckName } from "./jaml";
import type {
  Ante1InitialWindow,
  Ante1StreamPage,
  SeedSearchHit,
  SeedSearchMode,
} from "./highway-types";

export type MotelyWorkerRequest =
  | {
      readonly type: "init_session";
      readonly requestId: number;
      readonly seed: string;
      readonly deck: MotelyDeckName;
      readonly jamlSource?: string;
      readonly pageSize?: number;
    }
  | {
      readonly type: "fetch_next_page";
      readonly requestId: number;
      readonly sessionEpoch: number;
    }
  | {
      readonly type: "update_jaml";
      readonly requestId: number;
      readonly jamlSource: string;
    }
  | {
      readonly type: "check_jaml";
      readonly requestId: number;
      readonly jamlSource: string;
    }
  | {
      readonly type: "convert_jaml";
      readonly requestId: number;
      readonly jamlSource: string;
      readonly target: JamlFormat;
    }
  | {
      readonly type: "start_search";
      readonly requestId: number;
      readonly jamlSource: string;
      readonly deckOverride?: MotelyDeckName;
      readonly mode?: SeedSearchMode;
      readonly keywords?: readonly string[];
      readonly limit?: number;
    }
  | {
      readonly type: "cancel_search";
      readonly requestId: number;
    };

export type MotelyWorkerResponse =
  | { readonly type: "ready" }
  | {
      readonly type: "session_initialized";
      readonly requestId: number;
      readonly sessionEpoch: number;
      readonly window: Ante1InitialWindow;
    }
  | {
      readonly type: "page_loaded";
      readonly requestId: number;
      readonly sessionEpoch: number;
      readonly page: Ante1StreamPage;
    }
  | {
      readonly type: "jaml_checked";
      readonly requestId: number;
      readonly ok: boolean;
      readonly format?: JamlFormat;
      readonly normalizedJson?: string;
      readonly normalizedYaml?: string;
      readonly message?: string;
      readonly line?: number | null;
    }
  | {
      readonly type: "jaml_converted";
      readonly requestId: number;
      readonly ok: boolean;
      readonly output?: string;
      readonly message?: string;
      readonly line?: number | null;
    }
  | {
      readonly type: "search_progress";
      readonly requestId: number;
      readonly searchedSeeds: number;
      readonly matchingSeeds: number;
      readonly seedsPerMs: number;
    }
  | {
      readonly type: "search_hit";
      readonly requestId: number;
      readonly hit: SeedSearchHit;
    }
  | {
      readonly type: "search_done";
      readonly requestId: number;
      readonly hits: readonly SeedSearchHit[];
      readonly totalSeedsSearched: number;
      readonly elapsedMs: number;
      readonly cancelled: boolean;
    }
  | {
      readonly type: "error";
      readonly requestId: number;
      readonly message: string;
    };

const scope = self as unknown as DedicatedWorkerGlobalScope;

let activeSession: Ante1Session | null = null;
let sessionEpoch = 0;
let activeSearchToken: CancellationToken | null = null;

function post(msg: MotelyWorkerResponse): void {
  scope.postMessage(msg);
}

void ensureMotelyBooted()
  .then(() => {
    post({ type: "ready" });
  })
  .catch((err) => {
    post({
      type: "error",
      requestId: 0,
      message: err instanceof Error ? err.message : String(err),
    });
  });

scope.addEventListener("message", async (event: MessageEvent<MotelyWorkerRequest>) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  try {
    await ensureMotelyBooted();

    switch (msg.type) {
      case "init_session": {
        sessionEpoch += 1;
        const myEpoch = sessionEpoch;
        activeSession = createAnte1Session({
          seed: msg.seed,
          deck: msg.deck,
          jamlSource: msg.jamlSource,
          pageSize: msg.pageSize ?? 512,
        });
        post({
          type: "session_initialized",
          requestId: msg.requestId,
          sessionEpoch: myEpoch,
          window: activeSession.initial,
        });
        break;
      }

      case "fetch_next_page": {
        if (!activeSession || msg.sessionEpoch !== sessionEpoch) {
          return;
        }
        const page = activeSession.nextPage();
        post({
          type: "page_loaded",
          requestId: msg.requestId,
          sessionEpoch,
          page,
        });
        break;
      }

      case "update_jaml": {
        if (!activeSession) {
          const checked = validateAndNormalizeJaml(msg.jamlSource);
          post({
            type: "jaml_checked",
            requestId: msg.requestId,
            ok: checked.ok,
            ...(checked.ok
              ? {
                  format: checked.format,
                  normalizedJson: checked.normalizedJson,
                  normalizedYaml: checked.normalizedYaml,
                }
              : {
                  message: checked.message,
                  line: checked.line,
                }),
          });
          break;
        }

        // Re-initialize from page 0 so already-cached pages and pack buildings re-score JAML matches cleanly
        sessionEpoch += 1;
        const myEpoch = sessionEpoch;
        activeSession = createAnte1Session({
          seed: activeSession.seed,
          deck: activeSession.deck,
          jamlSource: msg.jamlSource,
          pageSize: activeSession.pageSize,
        });
        post({
          type: "session_initialized",
          requestId: msg.requestId,
          sessionEpoch: myEpoch,
          window: activeSession.initial,
        });
        break;
      }

      case "check_jaml": {
        const checked = validateAndNormalizeJaml(msg.jamlSource);
        if (checked.ok) {
          post({
            type: "jaml_checked",
            requestId: msg.requestId,
            ok: true,
            format: checked.format,
            normalizedJson: checked.normalizedJson,
            normalizedYaml: checked.normalizedYaml,
          });
        } else {
          post({
            type: "jaml_checked",
            requestId: msg.requestId,
            ok: false,
            message: checked.message,
            line: checked.line,
          });
        }
        break;
      }

      case "convert_jaml": {
        const checked = validateAndNormalizeJaml(msg.jamlSource);
        if (!checked.ok) {
          post({
            type: "jaml_converted",
            requestId: msg.requestId,
            ok: false,
            message: checked.message,
            line: checked.line,
          });
          break;
        }
        const output = convertJamlFormat(msg.jamlSource, msg.target);
        post({
          type: "jaml_converted",
          requestId: msg.requestId,
          ok: true,
          output,
        });
        break;
      }

      case "start_search": {
        if (activeSearchToken) {
          activeSearchToken.cancel();
          activeSearchToken = null;
        }
        const token = new CancellationToken();
        activeSearchToken = token;

        const summary = await runMotelySeedSearch(
          {
            jamlSource: msg.jamlSource,
            deckOverride: msg.deckOverride,
            mode: msg.mode,
            keywords: msg.keywords,
            limit: msg.limit ?? 20,
          },
          {
            onProgress: (p) => {
              post({
                type: "search_progress",
                requestId: msg.requestId,
                searchedSeeds: p.searchedSeeds,
                matchingSeeds: p.matchingSeeds,
                seedsPerMs: p.seedsPerMs,
              });
            },
            onHit: (hit) => {
              post({
                type: "search_hit",
                requestId: msg.requestId,
                hit,
              });
            },
          },
          token,
        );

        if (activeSearchToken === token) {
          activeSearchToken = null;
        }
        post({
          type: "search_done",
          requestId: msg.requestId,
          hits: summary.hits,
          totalSeedsSearched: summary.totalSeedsSearched,
          elapsedMs: summary.elapsedMs,
          cancelled: summary.cancelled,
        });
        break;
      }

      case "cancel_search": {
        if (activeSearchToken) {
          activeSearchToken.cancel();
          activeSearchToken = null;
        }
        break;
      }
    }
  } catch (err) {
    post({
      type: "error",
      requestId: msg.requestId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
});
