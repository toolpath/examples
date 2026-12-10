import { MAX_CRIB_LIBRARIES } from '@toolpath/quoting/inputs'
import {
  CaretRightIcon,
  CircleNotchIcon,
  FolderIcon,
  MagnifyingGlassIcon,
} from '@phosphor-icons/react'
import { Button, Input, Toggle } from '@toolpath/ui'
import { useEffect, useRef, useState } from 'react'

import { backend } from '../backend/backend'
import type { LibraryFolder, LibraryIndex } from '../backend/types'
import { focusFirstRow, moveInList } from './list-keys'
import {
  type Crib,
  cribToggled,
  librariesMatching,
  LIBRARY_PLACES,
  type LibraryChoice,
  libraryChoices,
  type LibraryFolderView,
  libraryFolderView,
  type LibraryPlace,
} from './settings'
import { InlineAction } from './inline-action'
import { LibraryRow } from './library-row'

/**
 * Each place's libraries, by name, read once a palette session in one call (`library_index`): Local
 * from its files, Hub and Cloud from Fusion's own copy on disk (else as last listed through Fusion),
 * or through Fusion on `refresh`.
 */
const placesRead = new Map<LibraryPlace, Promise<LibraryIndex>>()
const readPlace = (place: LibraryPlace, refresh = false): Promise<LibraryIndex> => {
  let read = refresh ? undefined : placesRead.get(place)
  if (!read) {
    read = backend.libraryIndex(place, refresh)
    read.catch(() => placesRead.delete(place))
    placesRead.set(place, read)
  }
  return read
}

/** "today 09:41", "8 Dec": when a list was made. */
const listedWhen = (seconds: number): string => {
  const at = new Date(seconds * 1000)
  return at.toDateString() === new Date().toDateString()
    ? `today ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : at.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

/** Grey rows where a folder's libraries will be, while Fusion reads them. */
const ReadingRows = () => {
  return (
    <li
      aria-label="Reading this folder"
      aria-busy="true"
      className="flex flex-col gap-1 px-2 py-1.5"
    >
      {['w-3/4', 'w-1/2', 'w-2/3'].map((width) => (
        <span key={width} className="flex items-center gap-2" aria-hidden>
          <span className="size-4 shrink-0 animate-pulse rounded bg-gray-100 dark:bg-zinc-800" />
          <span className={`h-3 animate-pulse rounded bg-gray-100 dark:bg-zinc-800 ${width}`} />
        </span>
      ))}
    </li>
  )
}

/** Each place's top folder, as Fusion's `urlByLocation` names it. */
const PLACE_ROOTS: Record<LibraryPlace, string> = {
  Local: 'toollibraryroot://Local',
  Hub: 'hub://',
  Cloud: 'cloud://',
}

/**
 * Hub and Cloud folders opened, each read from Fusion once a palette session (`library_folder`):
 * fast once Fusion has its libraries in hand, where a walk of every folder takes minutes.
 */
const foldersRead = new Map<string, Promise<LibraryFolder>>()
const readFolder = (url: string): Promise<LibraryFolder> => {
  let read = foldersRead.get(url)
  if (!read) {
    read = backend.libraryFolder(url)
    read.catch(() => foldersRead.delete(url))
    foldersRead.set(url, read)
  }
  return read
}

/** A folder of a place, as browsed: its name and URL. */
interface FolderStep {
  name: string
  url: string
}

export interface LibraryPickerProps {
  crib: Crib
  disabled: boolean
  onCrib: (crib: Crib) => void
}

/**
 * Where to look (Local, Hub, Cloud), then that place's libraries browsed by folder, or found by
 * typing part of a name. Local is listed whole from its files, at once; Hub and Cloud from Fusion's
 * own copy on disk, as fast. Where that copy can't be read, Hub and Cloud can be listed whole only
 * through Fusion, a walk of every folder that takes minutes: so they open a folder at a time from
 * Fusion, and their search covers the folders opened so far, or every folder once listed on request
 * (kept for next time). A click adds a library to the crib, last.
 */
export const LibraryPicker = ({ crib, disabled, onCrib }: LibraryPickerProps) => {
  const [place, setPlace] = useState<LibraryPlace>('Local')
  const [text, setText] = useState('')
  const [index, setIndex] = useState<LibraryIndex | { error: string } | null>(null)
  // The place to list whole through Fusion (Hub, Cloud), once: the list made then is read after.
  const [refresh, setRefresh] = useState<{ place: LibraryPlace; n: number } | null>(null)
  // Listed whole: the folder open, by name below the place. Through Fusion: the folders open, by URL.
  const [at, setAt] = useState<Array<string>>([])
  const [trail, setTrail] = useState<Array<FolderStep>>([])
  const [opened, setOpened] = useState<ReadonlyMap<string, LibraryFolder | { error: string }>>(
    new Map(),
  )
  const read = index && 'libraries' in index ? index : null
  // Hub and Cloud opened a folder at a time from Fusion: once their list is in, and not Fusion's copy;
  // or where neither could be read, so their libraries can still be reached.
  const live = place !== 'Local' && index !== null && read?.source !== 'cache'
  useEffect(() => {
    let cancelled = false
    setIndex(null)
    setAt([])
    setTrail([])
    readPlace(place, refresh?.place === place).then(
      (read) => !cancelled && setIndex(read),
      (e: Error) => !cancelled && setIndex({ error: e.message }),
    )
    return () => {
      cancelled = true
    }
  }, [place, refresh])
  useEffect(() => {
    if (refresh !== null && refresh.place !== place) {
      setRefresh(null)
    }
  }, [place, refresh])
  const folderUrl = trail.at(-1)?.url ?? PLACE_ROOTS[place]
  useEffect(() => {
    if (!live) {
      return
    }
    let cancelled = false
    readFolder(folderUrl).then(
      (read) => !cancelled && setOpened((was) => new Map(was).set(folderUrl, read)),
      (e: Error) =>
        !cancelled && setOpened((was) => new Map(was).set(folderUrl, { error: e.message })),
    )
    return () => {
      cancelled = true
    }
  }, [live, folderUrl])
  const full = crib.length >= MAX_CRIB_LIBRARIES
  const searching = text.trim() !== ''
  const add = (choice: LibraryChoice) => onCrib(cribToggled(crib, choice.entry))
  const path = [place, ...trail.map((step) => step.name)].join(' / ')
  const here = live ? opened.get(folderUrl) : undefined
  const hereRead = here && 'libraries' in here ? here : null
  // Hub and Cloud libraries seen: the whole list where it was made, and every folder opened.
  const [seen, setSeen] = useState<Array<{ url: string; name: string; path: string }>>([])
  useEffect(() => setSeen([]), [place])
  useEffect(() => {
    if (hereRead) {
      setSeen((was) => [
        ...was.filter((each) => !hereRead.libraries.some((library) => library.url === each.url)),
        ...hereRead.libraries.map((library) => ({ ...library, path })),
      ])
    }
  }, [hereRead, path])
  const pool = live ? [...(read?.libraries ?? []), ...seen] : (read?.libraries ?? [])
  const choices = libraryChoices(pool, crib)
  const found = searching ? librariesMatching(choices, text) : []
  const view: LibraryFolderView = live
    ? {
        folders: (hereRead?.folders ?? []).map((each) => ({ name: each.name, count: -1 })),
        libraries: libraryChoices(
          (hereRead?.libraries ?? []).map((library) => ({ ...library, path })),
          crib,
        ).filter((choice) => trail.length === 0 || choice.entry.kind === 'explicit'),
      }
    : libraryFolderView(choices, at)
  const steps = live ? trail.map((step) => step.name) : at
  const goUp = (depth: number) =>
    live ? setTrail(trail.slice(0, depth)) : setAt(at.slice(0, depth))
  const open = (name: string) => {
    if (live) {
      const url = hereRead?.folders.find((each) => each.name === name)?.url
      if (url) {
        setTrail([...trail, { name, url }])
      }
    } else {
      setAt([...at, name])
    }
  }
  const loading = live ? here === undefined : index === null
  // Keys: ↓ from the search box into the list; → opens the folder focused, ← goes up one, and the
  // first row of the folder opened takes the focus once it is read.
  const list = useRef<HTMLUListElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const focusFirst = useRef(false)
  useEffect(() => {
    if (focusFirst.current && !loading && focusFirstRow(list.current)) {
      focusFirst.current = false
    }
  })
  // How many libraries the place has (`choices` leads with Toolpath's own), or found of them.
  const listed = choices.length - 1
  const counted = searching
    ? `${found.length} of ${listed} ${place} libraries`
    : `${listed} ${place} ${listed === 1 ? 'library' : 'libraries'}`
  const listAll = () => {
    placesRead.delete(place)
    setRefresh((was) => ({ place, n: (was?.n ?? 0) + 1 }))
  }
  return (
    <div className="space-y-1.5">
      <Toggle
        value={place}
        onValueChange={(value) => setPlace(value as LibraryPlace)}
        disabled={disabled}
        size="lg"
        className="w-full [&>*]:flex-1"
        aria-label="Where to search for tool libraries"
      >
        {LIBRARY_PLACES.map((each) => (
          <Toggle.Item key={each} value={each}>
            {each}
          </Toggle.Item>
        ))}
      </Toggle>
      <div className="overflow-hidden rounded-md border border-gray-200 dark:border-zinc-700">
        <div className="border-b border-gray-100 p-1 dark:border-zinc-700">
          <Input
            id="library-search"
            name="library-search"
            type="search"
            variant="ghost"
            icon={MagnifyingGlassIcon}
            // The ghost input drops its text's padding but keeps the icon's -mr-1: the icon ran
            // into the words. A gap of its own instead.
            className="[&>[data-icon]]:mr-2"
            ref={search}
            autoFocus
            aria-label="Search tool libraries by name"
            placeholder={
              full
                ? `At most ${MAX_CRIB_LIBRARIES} libraries`
                : `Search ${place} libraries by name…`
            }
            value={text}
            disabled={disabled}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && focusFirstRow(list.current)) {
                e.preventDefault()
              }
            }}
          />
        </div>
        {searching ? null : (
          <nav
            aria-label="Library folder"
            className="flex flex-wrap items-center gap-0.5 border-b border-gray-100 px-2 py-1 text-xs text-gray-500 dark:text-zinc-300 dark:border-zinc-700"
          >
            {[place, ...steps].map((name, depth) => (
              <span key={`${depth}:${name}`} className="flex items-center gap-0.5">
                {depth > 0 ? <CaretRightIcon className="size-3" aria-hidden /> : null}
                {depth === steps.length ? (
                  <span
                    className="px-1 font-semibold text-gray-700 dark:text-zinc-200"
                    aria-current="location"
                  >
                    {name}
                  </span>
                ) : (
                  <Button
                    variant="muted"
                    size="sm"
                    className="h-auto px-1 py-0 text-xs"
                    onClick={() => goUp(depth)}
                  >
                    {name}
                  </Button>
                )}
              </span>
            ))}
          </nav>
        )}
        <ul
          ref={list}
          aria-label="Libraries and folders here"
          className="max-h-72 overflow-y-auto py-0.5"
          onKeyDown={(e) =>
            moveInList(e, {
              onRight: (row) => {
                const folder = row.dataset.folder
                if (folder !== undefined && !searching) {
                  focusFirst.current = true
                  open(folder)
                }
              },
              onLeft: () => {
                if (!searching && steps.length > 0) {
                  focusFirst.current = true
                  goUp(steps.length - 1)
                }
              },
              onTop: () => search.current?.focus(),
            })
          }
        >
          {searching
            ? found.map((choice) => (
                <LibraryRow
                  key={choice.entry.id}
                  choice={choice}
                  where={choice.path}
                  full={full}
                  disabled={disabled}
                  onAdd={add}
                />
              ))
            : [
                ...view.folders.map((each) => (
                  <li key={`folder:${each.name}`}>
                    <button
                      type="button"
                      data-row
                      data-folder={each.name}
                      aria-label={`Open folder ${each.name}`}
                      className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm outline-none hover:bg-gray-50 focus-visible:bg-info-lighten focus-visible:ring-2 focus-visible:ring-info/75 focus-visible:ring-inset dark:hover:bg-zinc-700/50 dark:focus-visible:bg-info/15"
                      disabled={disabled}
                      onClick={() => {
                        focusFirst.current = true
                        open(each.name)
                      }}
                    >
                      <FolderIcon
                        weight="duotone"
                        className="size-4 shrink-0 text-gray-500 dark:text-zinc-300"
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 truncate">{each.name}</span>
                      {each.count >= 0 ? (
                        <span className="shrink-0 text-2xs text-gray-400 dark:text-zinc-400">
                          {each.count}
                        </span>
                      ) : null}
                      <CaretRightIcon
                        className="size-3 shrink-0 text-gray-400 dark:text-zinc-400"
                        aria-hidden
                      />
                    </button>
                  </li>
                )),
                ...view.libraries.map((choice) => (
                  <LibraryRow
                    key={choice.entry.id}
                    choice={choice}
                    full={full}
                    disabled={disabled}
                    onAdd={add}
                  />
                )),
              ]}
          {!searching && loading ? <ReadingRows /> : null}
          {!searching && here && 'error' in here ? (
            <li className="px-2 py-1 text-xs text-danger">
              This folder can&apos;t be read: {here.error}
            </li>
          ) : null}
          {!loading &&
          (searching ? found.length === 0 : view.folders.length + view.libraries.length === 0) ? (
            <li className="px-2 py-1 text-xs text-gray-500 dark:text-zinc-300">
              {searching ? 'No library by that name.' : 'This folder is empty.'}
            </li>
          ) : null}
        </ul>
      </div>
      <p className="text-xs text-gray-500 dark:text-zinc-300">
        {index && 'error' in index ? (
          <>
            <span className="text-danger">
              {place} libraries can&apos;t be read: {index.error}.{' '}
            </span>
            {place !== 'Local' ? (
              <>
                {'Their folders open one at a time from Fusion · '}
                <InlineAction disabled={disabled} onClick={listAll}>
                  List every {place} library
                </InlineAction>
              </>
            ) : null}
          </>
        ) : refresh?.place === place && !read ? (
          <span className="inline-flex items-center gap-1.5">
            <CircleNotchIcon
              weight="bold"
              className="size-3 shrink-0 animate-spin text-info"
              aria-hidden
            />
            {`Listing every ${place} library through Fusion: this can take a few minutes, and is kept for next time.`}
          </span>
        ) : !read ? (
          `Reading ${place} libraries…`
        ) : place === 'Local' ? (
          `${counted}.`
        ) : read.source === 'cache' ? (
          <>
            {`${counted}, as Fusion last synced them · `}
            <InlineAction disabled={disabled} onClick={listAll}>
              Refresh through Fusion
            </InlineAction>
          </>
        ) : read.listedAt ? (
          <>
            {`${read.libraries.length} ${place} libraries, listed ${listedWhen(read.listedAt)} · `}
            <InlineAction disabled={disabled} onClick={listAll}>
              Refresh
            </InlineAction>
          </>
        ) : (
          <>
            {searching ? 'Searching the folders opened so far. ' : null}
            <InlineAction disabled={disabled} onClick={listAll}>
              List every {place} library
            </InlineAction>
            {' to search them all (a few minutes through Fusion, kept for next time).'}
          </>
        )}
        {read && read.failed > 0 ? ` ${read.failed} folders couldn’t be read.` : null}
      </p>
    </div>
  )
}
