import type { ReactElement, ReactNode } from "react";
import { ErrorBoundaryHandler, type ErrorComponent } from "next/dist/client/components/error-boundary";
import { describe, expect, it, vi } from "vitest";
import RouteError from "../app/error";

/**
 * "Try again" must reach the router. Next.js 16.3.0 renamed the prop that carries the retry
 * function from `unstable_retry` to `retry`, and neither the build nor tsc compares the props of
 * app/error.tsx with those Next.js passes, so the button threw on every click. This test takes
 * the props from the error boundary of the installed Next.js version.
 */

type Element = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

/** The first element of a type in a rendered tree. Components are not expanded. */
function find(node: ReactNode, type: unknown): Element | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child, type);
      if (found) return found;
    }
    return undefined;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return undefined;
  const element = node as Element;
  return element.type === type ? element : find(element.props.children, type);
}

describe("the route error page", () => {
  it("asks the router for the page again when Try again is clicked", () => {
    const refresh = vi.fn();
    const boundary = new ErrorBoundaryHandler({ pathname: "/", errorComponent: RouteError as ErrorComponent });
    boundary.context = { refresh } as unknown as typeof boundary.context;
    boundary.setState = vi.fn(); // the boundary is not mounted
    boundary.state = { ...boundary.state, ...ErrorBoundaryHandler.getDerivedStateFromError(new Error("test")) };

    const page = find(boundary.render(), RouteError);
    const button = find(RouteError(page?.props as Parameters<typeof RouteError>[0]), "button");
    expect(button?.props.children).toBe("Try again");
    (button?.props.onClick as () => void)();

    expect(refresh).toHaveBeenCalledOnce();
  });
});
