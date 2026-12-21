/**
 * Share: hands on the link to the view as it stands (view-route.ts). Where the system offers a share sheet - a
 * phone - it opens; elsewhere the link is copied, and a note says so. The note also says when a link the page
 * was opened with could not be followed, so a view that ignores what was sent is never left unexplained.
 */

export interface ShareButtonDeps {
  readonly parent: HTMLElement;
  /** The link to the view now, absolute. */
  link(): string;
  /** The page's title for the view now, for the share sheet. */
  title(): string;
  readonly navigator: Pick<Navigator, 'clipboard'> & Partial<Pick<Navigator, 'share'>>;
}

/** How long a note stays up. */
export const NOTE_MS = 3500;

export class ShareButton {
  readonly button: HTMLButtonElement;
  private readonly note: HTMLElement;
  private noteTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly deps: ShareButtonDeps) {
    const doc = deps.parent.ownerDocument;
    this.button = doc.createElement('button');
    this.button.type = 'button';
    this.button.id = 'share-view';
    this.button.textContent = 'Share';
    this.button.title = 'Share a link to this view';
    this.button.addEventListener('click', () => void this.share());
    this.note = doc.createElement('div');
    this.note.className = 'share-note';
    this.note.setAttribute('role', 'status');
    this.note.hidden = true;
    deps.parent.append(this.button, this.note);
  }

  /** Show a line of text for a few seconds. */
  say(text: string): void {
    this.note.textContent = text;
    this.note.hidden = false;
    if (this.noteTimer !== null) clearTimeout(this.noteTimer);
    this.noteTimer = setTimeout(() => {
      this.note.hidden = true;
      this.noteTimer = null;
    }, NOTE_MS);
  }

  async share(): Promise<void> {
    const url = this.deps.link();
    const { navigator } = this.deps;
    if (navigator.share) {
      try {
        await navigator.share({ title: this.deps.title(), url });
        return;
      } catch (error) {
        // Closing the sheet is a choice, not a failure; any other refusal falls back to copying.
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      this.say('Link copied');
    } catch {
      this.say(`Copy this link: ${url}`);
    }
  }

  dispose(): void {
    if (this.noteTimer !== null) clearTimeout(this.noteTimer);
    this.button.remove();
    this.note.remove();
  }
}
