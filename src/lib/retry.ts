/**
 * Sends a request again while the answer is one of `again`, with a longer wait each time (about 20 seconds in
 * all). The waits differ a little, so that people who were refused together don't all come back together.
 */
export async function retrying(send: () => Promise<Response>, again: number[], wait = (ms: number) => new Promise((r) => setTimeout(r, ms))) {
  let res = await send();
  for (let turn = 1; turn <= 5 && again.includes(res.status); turn++) {
    await res.body?.cancel();
    await wait(turn * 1000 * (0.8 + Math.random() * 0.6));
    res = await send();
  }
  return res;
}
