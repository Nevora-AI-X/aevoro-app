// Starts the app's daily job at 02:00 UTC, which is 10:00 in Malaysia.
export default async function daily() {
  const response = await fetch(`${process.env.URL}/api/jobs/daily`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.JOB_SECRET ?? ""}` },
  });
  console.log("Daily job", response.status, response.headers.get("content-type")?.includes("json") ? await response.text() : "");
  if (!response.ok) throw new Error(`The daily job answered ${response.status}`);
}

export const config = { schedule: "0 2 * * *" };
