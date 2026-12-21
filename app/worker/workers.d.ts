/**
 * The part of the Workers runtime the Worker uses, declared here rather than pulling in @cloudflare/workers-types for
 * three names. Request and Response are the DOM's, which the runtime's match for what is used.
 */

interface HTMLRewriterElement {
  /** Replaces the element's content with text, escaped. */
  setInnerContent(content: string, options?: { html?: boolean }): HTMLRewriterElement;
  /** Sets an attribute, its value escaped. */
  setAttribute(name: string, value: string): HTMLRewriterElement;
}

interface HTMLRewriterElementHandler {
  element?(element: HTMLRewriterElement): void | Promise<void>;
}

declare class HTMLRewriter {
  on(selector: string, handlers: HTMLRewriterElementHandler): HTMLRewriter;
  transform(response: Response): Response;
}
