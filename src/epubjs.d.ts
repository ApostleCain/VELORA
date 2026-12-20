declare module "epubjs" {
  export interface EpubTocItem {
    label: string;
    href: string;
  }
  export interface EpubLocation {
    start?: { percentage?: number; cfi?: string };
  }
  export interface EpubRendition {
    display(target?: string): Promise<void>;
    on(event: string, callback: (location: EpubLocation) => void): void;
    currentLocation(): { start?: { cfi?: string } };
    themes: {
      fontSize(size: string): void;
      register(name: string, rules: Record<string, unknown>): void;
      select(name: string): void;
    };
  }
  export interface EpubBook {
    ready: Promise<void>;
    navigation: { toc: EpubTocItem[] };
    on(event: string, callback: (error: Error) => void): void;
    locations: {
      generate(chars?: number): Promise<void>;
      percentageFromCfi(cfi: string): number;
    };
    renderTo(element: HTMLElement, options: Record<string, unknown>): EpubRendition;
    destroy(): void;
  }
  export default function ePub(url: string): EpubBook;
}
