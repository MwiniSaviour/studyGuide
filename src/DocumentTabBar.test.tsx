// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentTabBar } from "./DocumentTabBar";
import { DocumentTabs } from "./documentTabs";

Object.assign(Element.prototype, { scrollIntoView: () => {} });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLElement;
let tabs: DocumentTabs;
let host: HTMLElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  host = document.createElement("div");
  document.body.append(host);
  tabs = new DocumentTabs(host);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  host.remove();
  document.body.innerHTML = "";
});

describe("Document tab bar", () => {
  it("hides the library page from the document tabs", () => {
    tabs.open([{ kind: "sample", name: "Digital logic design" }]);
    tabs.library();
    act(() => root.render(createElement(DocumentTabBar, { tabs, tabKey: tabs.active })));
    expect(container.textContent).toContain("Digital logic design");
    expect(container.textContent).not.toContain("Library");
    expect(container.querySelectorAll(".document-tab")).toHaveLength(1);
  });
});
