'use client';

import { Icon } from '@vita/ui';
import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useUnsavedWork } from '../../components/unsaved-work';

const backLinkClassName =
  'inline-flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-foreground no-underline';

/**
 * Pinned recipe page bar. The Vita header scrolls away; this row stays
 * at the top of the viewport. Title is compact so the row fits on phones.
 */
export function RecipePageBar({
  title,
  backHref,
  backLabel,
  actions,
}: {
  title: string;
  backHref: string;
  backLabel: string;
  actions: ReactNode;
}): ReactElement {
  return (
    <div
      data-pinned-page-bar=""
      className="sticky top-0 z-20 flex w-full flex-nowrap items-center gap-2 border-b border-line bg-background py-2"
    >
      <RecipeBackLink href={backHref} label={backLabel} />
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight text-foreground">
        {title}
      </h1>
      <div className="ml-auto flex shrink-0 flex-nowrap items-center gap-2">
        {actions}
      </div>
    </div>
  );
}

/**
 * Icon-only back control. Confirms before leaving unsaved work.
 */
export function RecipeBackLink({
  href,
  label,
}: {
  href: string;
  label: string;
}): ReactElement {
  const router = useRouter();
  const unsaved = useUnsavedWork();
  const hrefRef = useRef(href);
  useLayoutEffect(() => {
    hrefRef.current = href;
  }, [href]);
  return (
    <a
      href={href}
      aria-label={label}
      className={backLinkClassName}
      onClick={(event) => {
        if (
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        ) {
          return;
        }
        event.preventDefault();
        void unsaved.confirmLeave('navigate').then((allowed) => {
          if (allowed) {
            router.push(hrefRef.current);
          }
        });
      }}
    >
      <Icon icon={ArrowLeft} size={20} />
    </a>
  );
}
