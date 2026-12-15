import { beforeEach, describe, expect, it } from "vitest";
import { buildRequest } from "../src/lib/build";
import { fresh, makeNode, model, useStore } from "./helpers";

beforeEach(fresh);

describe("prompt compilation details", () => {
  it("reports parser text followed by node-local text and matches the final request", async () => {
    const node = model("happy-wan");
    const parser = makeNode("parser", { x: -400, y: 0 });
    parser.data.text = "Character: Sarah\n---\nAction: place the rose";
    useStore.getState().addNode(parser);
    useStore.getState().connect({ source: parser.id, target: node.id, sourceHandle: null, targetHandle: "prompt" } as any);
    useStore.getState().updateData(node.id, { params: { ...node.data.params, prompt: "Warm candlelight." } });

    const result = await buildRequest(node.id, true);
    expect(result.body.input.prompt).toBe("Character: Sarah\nAction: place the rose\nWarm candlelight.");
    expect(result.textContributions.map(({ sourceLabel, kind, text }) => ({ sourceLabel, kind, text }))).toEqual([
      { sourceLabel: "Prompt Parser", kind: "connected", text: "Character: Sarah" },
      { sourceLabel: "Prompt Parser", kind: "connected", text: "Action: place the rose" },
      { sourceLabel: "This node", kind: "node", text: "Warm candlelight." },
    ]);
  });

  it("shows the exact text field even when a model calls it `msg` instead of `prompt`", async () => {
    const node = model("tts", { tts_id: "voice-1" });
    const prompt = makeNode("prompt", { x: -400, y: 0 });
    prompt.data.text = "Say the line softly.";
    useStore.getState().addNode(prompt);
    useStore.getState().connect({ source: prompt.id, target: node.id, sourceHandle: null, targetHandle: "prompt" } as any);

    const result = await buildRequest(node.id, true);
    expect(result.body.msg).toBe("Say the line softly.");
    expect(result.textContributions).toMatchObject([
      { portLabel: "Text to speak", sourceLabel: "Prompt", kind: "connected", text: "Say the line softly." },
    ]);
  });
});
