const dispatch =
  "https://api.github.com/repos/rjschie/talos/actions/workflows/talos-sync.yml/dispatches";

export default {
  async scheduled(controller, env) {
    if (!env.GITHUB_TOKEN) throw new Error("Missing GITHUB_TOKEN");
    const response = await fetch(dispatch, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        "Content-Type": "application/json",
        "User-Agent": "talos-upstream-sync",
        "X-GitHub-Api-Version": "2026-03-10",
      },
      body: JSON.stringify({ ref: "main" }),
    });
    if (!response.ok) throw new Error(`GitHub sync dispatch failed: HTTP ${response.status}`);
    const { html_url } = await response.json();
    console.log(
      "Dispatched Talos sync",
      new Date(controller.scheduledTime).toISOString(),
      html_url,
    );
  },
};
