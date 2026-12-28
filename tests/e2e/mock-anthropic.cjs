/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
// A stand-in for the Anthropic Messages API, for browser tests of the Claude engine with no
// network, key or cost. It answers every request with fixed AI observations in the engine's
// format. Usage: PORT=8799 node tests/e2e/mock-anthropic.cjs
// The answer changes with each call, so two scans give different levels to compare.
const http = require("http");

const PORT = Number(process.env.PORT || 8799);
let calls = 0;

// Every region and sign the engine asks for (see src/lib/engines/regions.ts), grade "0" unless set below.
const SIGNS = {
  forehead: ["lines", "texture", "breakouts", "oiliness", "spots_pigmentation", "evenness", "flaking"],
  glabella: ["lines", "redness", "breakouts", "oiliness"],
  temple: ["lines", "spots_pigmentation", "texture"],
  under_eye: ["dark_circles", "eye_bags", "lines", "texture"],
  nose: ["pores", "oiliness", "redness", "breakouts", "flaking"],
  cheek: ["pores", "redness", "spots_pigmentation", "texture", "breakouts", "evenness", "flaking"],
  perioral: ["lines", "spots_pigmentation", "texture", "breakouts", "redness", "flaking"],
  chin: ["breakouts", "texture", "oiliness", "pores", "redness"],
  jawline: ["breakouts", "texture", "spots_pigmentation", "redness"],
};
const REGIONS = ["forehead", "glabella", "temple_image_left", "temple_image_right", "under_eye_image_left", "under_eye_image_right",
  "nose", "cheek_image_left", "cheek_image_right", "perioral", "chin", "jawline"];

function regions(second) {
  const set = {
    forehead: { lines: ["2", "scattered", ["horizontal"]], oiliness: ["3", "widespread", ["shine"]] },
    glabella: { lines: ["1", "single", ["vertical"]] },
    temple_image_left: { lines: ["2", "scattered", ["fanning"]] },
    temple_image_right: { lines: ["1", "single", ["fanning"]] },
    under_eye_image_left: { dark_circles: ["2", "widespread", ["brownish"]], lines: ["2", "scattered", ["fine"]] },
    under_eye_image_right: { dark_circles: ["2", "widespread", ["brownish"]], lines: ["1", "single", ["fine"]] },
    nose: { pores: ["3", "widespread", ["with_blackheads"]], oiliness: ["3", "widespread", ["shine"]] },
    cheek_image_left: { pores: ["2", "scattered", []], texture: ["2", "scattered", ["uneven_surface"]], redness: second ? ["2", "scattered", ["patchy"]] : ["1", "single", []] },
    cheek_image_right: { spots_pigmentation: ["2", "scattered", ["small_spots"]], redness: ["1", "single", []] },
    chin: { breakouts: ["2", "scattered", ["closed_bumps"]] },
    jawline: { breakouts: ["1", "single", ["red_bumps"]] },
  };
  // The list format the engine asks for (RegionObservationsWire).
  const out = [];
  for (const r of REGIONS) {
    const kind = r.replace(/_image_(left|right)$/, "");
    const signs = [];
    for (const s of SIGNS[kind]) {
      const [grade, spread, features] = set[r]?.[s] ?? ["0", "none", []];
      signs.push({ sign: s, grade, spread, features });
    }
    out.push({ region: r, visibility: "full", signs });
  }
  return { redness_judgeable: "yes", regions: out, referrals: [] };
}

function answer(n) {
  const second = n % 2 === 0;
  return {
    photo: { one_real_face: true, lighting: "uneven", makeup: "none_seen", filter_or_retouching: "none_seen", focus: "sharp" },
    whole_face: {
      lines: "some", pores: second ? "some" : "more", texture: "some", breakouts: "few", redness: second ? "some" : "few",
      spots_pigmentation: "some", radiance: "few", evenness: "some", oiliness: "more", dark_circles: "some",
    },
    ...regions(second),
  };
}

http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) {
        res.writeHead(404, { "content-type": "application/json" });
        return res.end(JSON.stringify({ type: "error", error: { type: "not_found_error", message: "not found" } }));
      }
      calls += 1;
      const sent = JSON.parse(body);
      const image = sent.messages?.[0]?.content?.find((x) => x.type === "image");
      console.log(`call ${calls}: model ${sent.model}, image ${Math.round((image?.source?.data?.length ?? 0) * 0.75 / 1024)} KB`);
      // Like the real API, refuse an answer format whose grammar would be too large. The real limit
      // isn't published; the live API refused the 24 KB schema of 22 Dec 2026, so this refuses 10 KB and up.
      const schema = sent.output_config?.format?.schema;
      if (schema && JSON.stringify(schema).length > Number(process.env.MOCK_MAX_SCHEMA || 10000)) {
        res.writeHead(400, { "content-type": "application/json", "request-id": `req_mock_${calls}` });
        return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "The compiled grammar is too large, which would cause performance issues. Simplify your tool schemas or reduce the number of strict tools." } }));
      }
      res.writeHead(200, { "content-type": "application/json", "request-id": `req_mock_${calls}` });
      res.end(
        JSON.stringify({
          id: `msg_mock_${calls}`,
          type: "message",
          role: "assistant",
          model: sent.model,
          content: [
            { type: "thinking", thinking: "", signature: "mock" },
            { type: "text", text: JSON.stringify(answer(calls)) },
          ],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 3400, output_tokens: 520, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
        }),
      );
    });
  })
  .listen(PORT, process.env.HOST || "127.0.0.1", () => console.log(`Mock Anthropic API on http://127.0.0.1:${PORT}`));
