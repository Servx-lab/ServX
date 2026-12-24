import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { ShareMeter } from "./share-meter";

const parts = [
  { id: "ok", name: "Healthy", value: 31, tone: "approved" as const },
  { id: "err", name: "Errors", value: 3, tone: "redline" as const },
  { id: "other", name: "Other", value: 1, tone: "neutral" as const },
];

describe("ShareMeter", () => {
  it("shows the total until a part is focused, then that part's count", () => {
    render(<ShareMeter parts={parts} unit="Services" />);
    expect(screen.getByText("35 Services")).toBeTruthy();

    const errors = screen.getByRole("button", { name: /Errors 3/ });
    fireEvent.focus(errors);
    expect(screen.getByText("3 Errors")).toBeTruthy();

    fireEvent.blur(errors);
    expect(screen.getByText("35 Services")).toBeTruthy();
  });

  it("sizes each segment by its share", () => {
    const { container } = render(<ShareMeter parts={parts} unit="Services" />);
    const grow = [...container.querySelectorAll("i[data-segment]")].map((el) => (el as HTMLElement).style.flexGrow);
    expect(grow).toEqual(["31", "3", "1"]);
  });
});
