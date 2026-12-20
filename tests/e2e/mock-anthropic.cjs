/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
// A stand-in for the Anthropic Messages API, for browser tests of the Claude engine with no
// network, key or cost. It answers every request with fixed AI observations in the engine's
// format. Usage: PORT=8799 node tests/e2e/mock-anthropic.cjs
// The answer changes with each call, so two scans give different levels to compare.
const http = require("http");

const PORT = Number(process.env.PORT || 8799);
let calls = 0;

function answer(n) {
  const second = n % 2 === 0;
  return {
    photo: { one_real_face: true, lighting: "uneven", makeup: "none_seen", filter_or_retouching: "none_seen", focus: "sharp" },
    whole_face: {
      lines: "some", pores: second ? "some" : "more", texture: "some", breakouts: "few", redness: second ? "some" : "few",
      spots_pigmentation: "some", radiance: "few", evenness: "some", oiliness: "more", dark_circles: "some",
    },
    areas: {
      forehead: { lines: "some", texture: "few", breakouts: "few", oiliness: "more", spots_pigmentation: "few" },
      under_eyes: { dark_circles: "some", lines: "some" },
      nose: { pores: "more", oiliness: "more", redness: "few", breakouts: "few" },
      cheek_image_left: { pores: "some", redness: "few", spots_pigmentation: "few", texture: "some", breakouts: "few" },
      cheek_image_right: { pores: "few", redness: "few", spots_pigmentation: "some", texture: "few", breakouts: "few" },
      chin: { breakouts: "some", texture: "few", oiliness: "few" },
    },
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
  .listen(PORT, "127.0.0.1", () => console.log(`Mock Anthropic API on http://127.0.0.1:${PORT}`));
