import React from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MessageText } from "./message-text";
afterEach(cleanup);
it("renders anchors safely and leaves HTML literal", () => {
  const text = '<img src=x onerror=alert(1)> https://example.com/?a=1&b=2 javascript:alert(1) data:text/html,<script>x</script>';
  const { container } = render(<p><MessageText text={text} /></p>);
  expect(container.textContent).toBe(text);
  expect(container.querySelector("img, script, [onerror]")).toBeNull();
  const link = screen.getByRole("link");
  expect(link.getAttribute("href")).toBe("https://example.com/?a=1&b=2");
  expect(link.getAttribute("target")).toBe("_blank"); expect(link.getAttribute("rel")).toBe("noopener noreferrer");
});
it("renders www links and multiple historical links with no fetch or preview", () => {
  render(<MessageText text="Ancien message www.youtube.com https://drive.google.com/?id=1" />);
  expect(screen.getAllByRole("link")).toHaveLength(2);
  expect(screen.getAllByRole("link")[0].getAttribute("href")).toBe("https://www.youtube.com");
});
