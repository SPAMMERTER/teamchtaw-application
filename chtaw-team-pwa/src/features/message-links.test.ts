import { expect, it } from "vitest";
import { messageLinks } from "./message-links";

it.each([
  "https://instagram.com/team?igsh=abc%2B123&utm_source=chat#post",
  "http://facebook.com/team", "https://youtu.be/abc?t=42", "https://tiktok.com/@team/video/123",
  "https://drive.google.com/file/d/123/view?usp=sharing", "www.example.com/path?a=1&b=2",
])("detects %s without truncating parameters", value => {
  expect(messageLinks(value)).toEqual([{ text: value, href: value.startsWith("www.") ? "https://" + value : value }]);
});
it("preserves mixed text, newlines and multiple links", () => {
  const input = "Ancien message : https://example.com?a=1&b=2\npuis www.example.org et du texte.";
  const parts = messageLinks(input);
  expect(parts.map(part => part.text).join("")).toBe(input);
  expect(parts.filter(part => part.href)).toHaveLength(2);
});
it("handles punctuation and balanced parentheses", () => {
  const parts = messageLinks("Voir (https://example.com/a_(b)). Puis https://example.org!");
  expect(parts.filter(part => part.href).map(part => part.href)).toEqual(["https://example.com/a_(b)", "https://example.org"]);
});
it.each(["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "javascript:https://example.com", "https://", "www."])("keeps unsafe or invalid %s as plain text", value => {
  expect(messageLinks(value)).toEqual([{ text: value }]);
});
it("retains long URL data intact", () => {
  const value = "https://example.com/?token=" + "abc%2F".repeat(500);
  expect(messageLinks(value)).toEqual([{ text: value, href: value }]);
});
