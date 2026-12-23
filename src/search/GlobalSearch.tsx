import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CompanyLogo } from '../dashboard/CompanyIdentity';
import { money } from '../dashboard/components';
import { AppIcon } from '../ui/AppIcon';
import { DialogPortal, openTaskDialog, popupEvent } from '../ui/overlay';
import {
  searchGlobalIndex,
  triggerCandidateFocusNavigation,
  triggerCandidateSearchNavigation,
  type SearchCandidateResult,
  type SearchCompanyResult,
  type SearchExperienceResult,
  type SearchRoleResult,
  type SearchSectionKey,
} from './global-search';
import { useGlobalSearchData } from './useGlobalSearchData';

type FlatItem =
  | { id: string; kind: 'company'; item: SearchCompanyResult }
  | { id: string; kind: 'experience'; item: SearchExperienceResult }
  | { id: string; kind: 'candidate'; item: SearchCandidateResult }
  | { id: string; kind: 'role'; item: SearchRoleResult };

const quickTerms = ['Deloitte', 'JPMC', 'Barclays', 'Software', 'Intern'];
const SEARCH_PREFIX = 'Search ';
const placeholderSuffixes = [
  'companies…',
  'roles…',
  'candidates…',
  'roll numbers…',
  'experience blogs…',
  'anything…',
];
const sectionTitles: Record<SearchSectionKey, string> = {
  companies: 'Companies',
  experiences: 'Experience posts',
  candidates: 'Students',
  roles: 'Roles',
};

function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function useTypingPlaceholder(active: boolean): string {
  const [text, setText] = useState(`${SEARCH_PREFIX}${placeholderSuffixes[0]}`);

  useEffect(() => {
    if (!active) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setText('Search company, role, name, roll…');
      return;
    }

    let prefixIndex = 0;
    let suffixIndex = 0;
    let charIndex = 0;
    let deleting = false;
    let timer: number | undefined;

    const tick = () => {
      // Animate "Search " only once, then keep cycling just the suffix after it.
      if (prefixIndex < SEARCH_PREFIX.length) {
        prefixIndex++;
        setText(SEARCH_PREFIX.slice(0, prefixIndex));
        timer = window.setTimeout(tick, 55);
        return;
      }

      const suffix = placeholderSuffixes[suffixIndex];
      if (!deleting) {
        charIndex++;
        setText(SEARCH_PREFIX + suffix.slice(0, charIndex));
        if (charIndex >= suffix.length) {
          deleting = true;
          timer = window.setTimeout(tick, 1300);
        } else {
          timer = window.setTimeout(tick, 55);
        }
      } else {
        charIndex--;
        setText(SEARCH_PREFIX + suffix.slice(0, charIndex));
        if (charIndex <= 0) {
          deleting = false;
          suffixIndex = (suffixIndex + 1) % placeholderSuffixes.length;
          timer = window.setTimeout(tick, 200);
        } else {
          timer = window.setTimeout(tick, 30);
        }
      }
    };

    setText('');
    timer = window.setTimeout(tick, 140);
    return () => window.clearTimeout(timer);
  }, [active]);

  return text;
}

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [activated, setActivated] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const modalRef = useRef<HTMLDialogElement>(null);
  const modalInputRef = useRef<HTMLInputElement>(null);
  const selfPopupRef = useRef(false);

  const data = useGlobalSearchData(activated, query);
  const animatedPlaceholder = useTypingPlaceholder((open || modalOpen) && !query);
  const results = useMemo(
    () => searchGlobalIndex(query, data.batches, data.experienceCompanies, data.experiencePosts, data.directoryCompanies),
    [query, data.batches, data.experienceCompanies, data.experiencePosts, data.directoryCompanies],
  );
  const companyLogoByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of data.experienceCompanies) {
      if (row.companyKey && row.companyLogo) map.set(row.companyKey, row.companyLogo);
    }
    return map;
  }, [data.experienceCompanies]);

  const flatItems = useMemo<FlatItem[]>(() => {
    const items: FlatItem[] = [];
    for (const section of results.sectionOrder) {
      if (section === 'companies') {
        for (const item of results.companies) items.push({ id: `company:${item.key}:${item.year ?? 'exp'}`, kind: 'company', item });
      } else if (section === 'experiences') {
        for (const item of results.experiences) items.push({ id: `experience:${item.id}`, kind: 'experience', item });
      } else if (section === 'candidates') {
        for (const item of results.candidates) items.push({ id: `candidate:${item.year}:${item.roll}:${item.companyKey}:${item.role}`, kind: 'candidate', item });
      } else if (section === 'roles') {
        for (const item of results.roles) items.push({ id: `role:${item.role}`, kind: 'role', item });
      }
    }
    return items;
  }, [results]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const closeAll = useCallback((returnFocus = false) => {
    setOpen(false);
    if (modalRef.current?.open) modalRef.current.close();
    setModalOpen(false);
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const openSearch = useCallback(() => {
    setActivated(true);
    selfPopupRef.current = true;
        try {
          if (isMobileViewport()) {
            setOpen(false);
            setModalOpen(true);
            if (modalRef.current && !modalRef.current.open && triggerRef.current) {
              openTaskDialog(modalRef.current, triggerRef.current);
            }
            requestAnimationFrame(() => modalInputRef.current?.focus({ preventScroll: true }));
          } else {
            window.dispatchEvent(new CustomEvent(popupEvent));
            setModalOpen(false);
            setOpen(true);
            requestAnimationFrame(() => desktopInputRef.current?.focus({ preventScroll: true }));
          }
        } finally {
          selfPopupRef.current = false;
        }
      }, []);

  // Close on hash navigation or when another header popup opens.
  useEffect(() => {
    const onHash = () => closeAll(false);
    const onOtherPopup = () => {
      if (!selfPopupRef.current) closeAll(false);
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener(popupEvent, onOtherPopup);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener(popupEvent, onOtherPopup);
    };
  }, [closeAll]);

  // Close desktop dropdown when clicking outside.
  // Use `click` (not `pointerdown`) so collapsing the navbar pill never shifts Home/logo out from under the pointer mid-click.
  useEffect(() => {
    if (!open) return;
    const onClickOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) closeAll(false);
    };
    document.addEventListener('click', onClickOutside);
    return () => document.removeEventListener('click', onClickOutside);
  }, [open, closeAll]);

  // Keyboard shortcuts: Ctrl/Cmd+K or / opens global search cleanly.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
        return;
      }
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditableTarget(event.target)) {
        event.preventDefault();
        openSearch();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [openSearch]);

  const navigateItem = useCallback((entry: FlatItem) => {
    closeAll(false);
    if (entry.kind === 'candidate') {
      triggerCandidateFocusNavigation(entry.item.year, entry.item.companyKey, entry.item.roll, entry.item.name);
      return;
    }
    if (entry.kind === 'role') {
      triggerCandidateSearchNavigation(entry.item.primaryYear, '', entry.item.role);
      return;
    }
    location.hash = entry.item.href.replace(/^#/, '');
  }, [closeAll]);

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (query) setQuery('');
      else closeAll(true);
      return;
    }
    if (event.key === 'ArrowDown' && flatItems.length) {
      event.preventDefault();
      setActiveIndex(prev => (prev + 1) % flatItems.length);
      return;
    }
    if (event.key === 'ArrowUp' && flatItems.length) {
      event.preventDefault();
      setActiveIndex(prev => (prev - 1 + flatItems.length) % flatItems.length);
      return;
    }
    if (event.key === 'Enter' && flatItems[activeIndex]) {
      event.preventDefault();
      navigateItem(flatItems[activeIndex]);
    }
  };

  function renderResultsBody(): ReactNode {
    const hasQuery = query.trim().length > 0;
    const isInitialLoading = data.batchesLoading && !data.batches.length && !data.experienceCompanies.length;

    if (!hasQuery) {
      return (
        <div className="global-search-empty">
          <p className="global-search-hint">
            Search companies, roles, students, roll numbers, or experience blogs across 2025–2027.
          </p>
          <div className="global-search-quick">
            {quickTerms.map(term => (
              <button
                key={term}
                type="button"
                className="global-search-chip"
                onClick={() => {
                  setQuery(term);
                  (modalOpen ? modalInputRef.current : desktopInputRef.current)?.focus({ preventScroll: true });
                }}
              >
                {term}
              </button>
            ))}
          </div>
          {isInitialLoading && <p className="global-search-status" role="status">Loading batch data…</p>}
        </div>
      );
    }

    if (isInitialLoading) {
      return <p className="global-search-status" role="status">Searching across 2025, 2026 &amp; 2027…</p>;
    }

    if (!results.total) {
      return (
        <div className="global-search-empty">
          <p className="global-search-status" role="status">
            {data.postsLoading ? 'Checking experience posts…' : `No matches for "${query.trim()}"`}
          </p>
          {!data.postsLoading && (
            <p className="global-search-hint">Try a company name, role, student name, or roll number.</p>
          )}
        </div>
      );
    }

    let runningIndex = -1;
    const sectionNodes = results.sectionOrder.map(sectionKey => {
      const sectionItems = results[sectionKey];
      if (!sectionItems.length) return null;

      return (
        <section className="global-search-group" key={sectionKey} aria-label={sectionTitles[sectionKey]}>
          <header className="global-search-group-head">
            <span>{sectionTitles[sectionKey]}</span>
            {sectionKey === 'experiences' && data.postsLoading && <span className="global-search-loading-dot">Updating…</span>}
          </header>
          <ul role="listbox" className="global-search-list">
            {sectionKey === 'companies' && results.companies.map(item => {
              const index = ++runningIndex;
              const rowId = `company:${item.key}:${item.year ?? 'exp'}`;
              return (
                <li key={rowId} className={index === activeIndex ? 'is-active' : undefined}>
                  <div className="global-search-company-row" onMouseEnter={() => setActiveIndex(index)}>
                    <a
                      href={item.href}
                      className="global-search-item"
                      onClick={event => {
                        event.preventDefault();
                        navigateItem({ id: rowId, kind: 'company', item });
                      }}
                    >
                      <CompanyLogo companyKey={item.key} name={item.name} communityLogo={item.companyLogo} size="small" />
                      <span className="global-search-item-main">
                        <strong>
                          {item.name}
                          {item.year !== null && <span className="global-search-company-year"> · {item.year}</span>}
                        </strong>
                        <span className="global-search-item-meta">
                          {item.experienceOnly
                            ? 'Experience blog only'
                            : `${item.totalHired} ${item.totalHired === 1 ? 'selection' : 'selections'}${item.highestCtc !== null ? ` · ${money(item.highestCtc)}` : ''}`}
                        </span>
                      </span>
                    </a>
                    {item.showExperienceLink && item.experienceHref && (
                      <a
                        href={item.experienceHref}
                        className="global-search-exp-btn"
                        aria-label={`View ${item.experienceCount} ${item.experienceCount === 1 ? 'experience' : 'experiences'} for ${item.name}`}
                        onClick={event => {
                          event.preventDefault();
                          event.stopPropagation();
                          closeAll(false);
                          location.hash = item.experienceHref!.replace(/^#/, '');
                        }}
                      >
                        {item.experienceCount} {item.experienceCount === 1 ? 'exp' : 'exps'}
                        <span aria-hidden="true">↗</span>
                      </a>
                    )}
                  </div>
                </li>
              );
            })}

            {sectionKey === 'experiences' && results.experiences.map(item => {
              const index = ++runningIndex;
              return (
                <li key={`experience:${item.id}`} className={index === activeIndex ? 'is-active' : undefined}>
                  <a
                    href={item.href}
                    className="global-search-item"
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={event => {
                      event.preventDefault();
                      navigateItem({ id: `experience:${item.id}`, kind: 'experience', item });
                    }}
                  >
                    <CompanyLogo companyKey={item.companyKey} name={item.companyName} communityLogo={item.companyLogo} size="small" />
                    <span className="global-search-item-main">
                      <strong>{item.title}</strong>
                      <span className="global-search-item-meta">
                        {item.companyName}{item.role ? ` · ${item.role}` : ''}
                      </span>
                    </span>
                    <span className="global-search-item-badges">
                      <span className="global-search-badge is-accent">Blog</span>
                      {item.year && <span className="global-search-badge">{item.year}</span>}
                    </span>
                  </a>
                </li>
              );
            })}

            {sectionKey === 'candidates' && results.candidates.map(item => {
              const index = ++runningIndex;
              return (
                <li key={`candidate:${item.year}:${item.roll}:${item.companyKey}:${item.role}`} className={index === activeIndex ? 'is-active' : undefined}>
                  <a
                    href={item.href}
                    className="global-search-item"
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={event => {
                      event.preventDefault();
                      navigateItem({ id: `candidate:${item.year}:${item.roll}:${item.companyKey}:${item.role}`, kind: 'candidate', item });
                    }}
                  >
                    <CompanyLogo
                      companyKey={item.companyKey}
                      name={item.company}
                      communityLogo={companyLogoByKey.get(item.companyKey)}
                      size="small"
                    />
                    <span className="global-search-item-main">
                      <strong>{item.name}</strong>
                      <span className="global-search-item-meta">
                        {item.roll} · {item.branch} · {item.company} ({item.role})
                      </span>
                    </span>
                    <span className="global-search-item-badges">
                      <span className="global-search-badge">{item.year}</span>
                    </span>
                  </a>
                </li>
              );
            })}

            {sectionKey === 'roles' && results.roles.map(item => {
              const index = ++runningIndex;
              return (
                <li key={`role:${item.role}`} className={index === activeIndex ? 'is-active' : undefined}>
                  <a
                    href={item.href}
                    className="global-search-item"
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={event => {
                      event.preventDefault();
                      navigateItem({ id: `role:${item.role}`, kind: 'role', item });
                    }}
                  >
                    {item.companyItems.length === 1 ? (
                      <CompanyLogo companyKey={item.companyItems[0].key} name={item.companyItems[0].name} communityLogo={item.companyItems[0].companyLogo} size="small" />
                    ) : item.companyItems.length > 1 ? (
                      <span className="global-search-logo-stack" aria-hidden="true">
                        {item.companyItems.map(company => (
                          <CompanyLogo key={company.key} companyKey={company.key} name={company.name} communityLogo={company.companyLogo} size="small" />
                        ))}
                      </span>
                    ) : (
                      <span className="global-search-glyph" aria-hidden="true"><AppIcon name="briefcase" /></span>
                    )}
                    <span className="global-search-item-main">
                      <strong>{item.role}</strong>
                      <span className="global-search-item-meta">
                        {item.years.join(', ')} · {item.count} {item.count === 1 ? 'selection' : 'selections'}
                        {item.companies.length ? ` · ${item.companies.join(', ')}` : ''}
                      </span>
                    </span>
                    <span className="global-search-item-badges">
                      <span className="global-search-badge">{item.primaryYear}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      );
    });

    return (
      <>
        {sectionNodes}
        {data.partialError && (
          <p className="global-search-footnote">Some batch data could not be loaded right now; showing available results.</p>
        )}
      </>
    );
  }

  return (
    <div className={`global-search${open ? ' is-expanded' : ''}`} ref={rootRef}>
      <div className="global-search-bar">
        <button
          ref={triggerRef}
          type="button"
          className="auth-button global-search-trigger"
          aria-label="Global search"
          aria-expanded={open || modalOpen}
          title="Search across 2025–2027 & experiences (Ctrl+K or /)"
          onClick={() => {
            if (open && !isMobileViewport()) closeAll(false);
            else openSearch();
          }}
        >
          <AppIcon name="search" />
        </button>

        <div className="global-search-input-wrap" aria-hidden={!open}>
          <input
            ref={desktopInputRef}
            type="search"
            className="global-search-input"
            placeholder={animatedPlaceholder || 'Search…'}
            aria-label="Search companies, roles, students, roll numbers and experiences"
            tabIndex={open ? 0 : -1}
            value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
          />
          {query ? (
            <button
              type="button"
              className="global-search-clear"
              aria-label="Clear search"
              tabIndex={open ? 0 : -1}
              onClick={() => {
                setQuery('');
                desktopInputRef.current?.focus({ preventScroll: true });
              }}
            >
              <AppIcon name="close" />
            </button>
          ) : (
            <button
              type="button"
              className="global-search-clear"
              aria-label="Close search"
              tabIndex={open ? 0 : -1}
              onClick={() => closeAll(true)}
            >
              <AppIcon name="close" />
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="global-search-dropdown" role="region" aria-label="Search results">
          {renderResultsBody()}
        </div>
      )}

      <DialogPortal>
        <dialog
          ref={modalRef}
          className="global-search-modal"
          aria-label="Global search"
          onClose={() => setModalOpen(false)}
          onClick={event => {
            if (event.target === event.currentTarget) closeAll(true);
          }}
        >
          <div className="global-search-modal-inner">
            <div className="global-search-modal-head">
              <button
                type="button"
                className="global-search-modal-back"
                aria-label="Close search"
                onClick={() => closeAll(true)}
              >
                <AppIcon name="back" />
              </button>
              <div className="global-search-modal-field">
                <AppIcon name="search" />
                <input
                  ref={modalInputRef}
                  type="search"
                  className="global-search-modal-input"
                  placeholder={animatedPlaceholder || 'Search…'}
                  aria-label="Search companies, roles, students, roll numbers and experiences"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  onKeyDown={onInputKeyDown}
                />
                {query && (
                  <button
                    type="button"
                    className="global-search-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery('');
                      modalInputRef.current?.focus({ preventScroll: true });
                    }}
                  >
                    <AppIcon name="close" />
                  </button>
                )}
              </div>
            </div>
            <div className="global-search-modal-body">
              {renderResultsBody()}
            </div>
          </div>
        </dialog>
      </DialogPortal>
    </div>
  );
}
