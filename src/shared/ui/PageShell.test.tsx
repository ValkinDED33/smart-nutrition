import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageShell } from "./PageShell";

describe("compact workspace page", () => {
  it("puts the action below the title on phones and keeps the content unframed", () => {
    const html = renderToString(<PageShell workspace title="Food" action={<button>Add meal</button>}>
      <input aria-label="Food search" />
    </PageShell>);
    expect(html).toContain('data-workspace-page="true"');
    expect(html).toMatch(/@media \(min-width:0px\)\{[^}]*flex-direction:column/);
    expect(html).toMatch(/@media \(min-width:600px\)\{[^}]*flex-direction:row/);
    expect(html).toContain("overflow-wrap:anywhere");
    expect(html).not.toContain("sn-page-hero");
    expect(html).toContain('aria-label="Food search"');
  });
});
