#!/usr/bin/env node
// Brings quoting's changes into the add-in's ported copy (app/src/quoting/), and checks the copy
// still follows this codebase's rules. The procedure around it is in
// .claude/skills/sync-quoting/SKILL.md; the record of what was copied from where is
// scripts/quoting-sync.json.
//
//   node scripts/sync-quoting.mjs status [--to <rev>]   what changed upstream, nothing written
//   node scripts/sync-quoting.mjs merge  [--to <rev>]   3-way merge into app/src/quoting/
//   node scripts/sync-quoting.mjs check                 the cleanup rules, over app/src/quoting/
//   node scripts/sync-quoting.mjs record --to <rev>     note <rev> as the commit now synced from
//
// --services <dir> is the toolpath_services checkout (default: a sibling of this repo, or
// $TOOLPATH_SERVICES). --to defaults to origin/main, fetched first unless --no-fetch.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, posix, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ADDIN = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = resolve(ADDIN, '..')
const PORT = join(ADDIN, 'app/src/quoting')
const CONFIG_PATH = join(ADDIN, 'scripts/quoting-sync.json')
const WORK = join(ADDIN, '.quoting-sync')

const args = process.argv.slice(2)
const command = args[0]
const option = (name) => {
  const i = args.indexOf(name)
  return i === -1 ? undefined : args[i + 1]
}
const services = resolve(
  option('--services') ?? process.env.TOOLPATH_SERVICES ?? join(REPO, '../toolpath_services'),
)
const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))

const git = (...gitArgs) =>
  execFileSync('git', ['-C', services, ...gitArgs], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'ignore'],
  })

/** The upstream file at a commit, or null where it doesn't exist there. */
const upstream = (rev, file) => {
  try {
    return git('show', `${rev}:${config.upstreamPath}/${file}`)
  } catch {
    return null
  }
}

/** Upstream formats with oxfmt; this repo with prettier. Format both sides alike before merging. */
const format = async (text, file) => {
  const prettier = await import('prettier')
  const options = (await prettier.resolveConfig(join(PORT, file))) ?? {}
  try {
    return await prettier.format(text, { ...options, filepath: join(PORT, file) })
  } catch {
    return text
  }
}

/** Every file under `dir`, as a path from `from` (the copy, by default). */
const walk = (dir, from = PORT) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walk(join(dir, entry.name), from)
      : [posix.normalize(relative(from, join(dir, entry.name)).split('\\').join('/'))],
  )

/** Each file of the copy, by how it maps upstream. */
const classify = () => {
  const splitOf = new Map()
  for (const [source, files] of Object.entries(config.splits)) {
    for (const file of files) splitOf.set(file, source)
  }
  const oneToOne = []
  const unmapped = []
  for (const file of walk(PORT).sort()) {
    if (file in config.notUpstream || file in config.replaced || splitOf.has(file)) continue
    if (upstream(config.commit, file) === null) unmapped.push(file)
    else oneToOne.push(file)
  }
  return { oneToOne, unmapped }
}

const resolveTarget = () => {
  const to = option('--to') ?? 'origin/main'
  if (!args.includes('--no-fetch') && to.startsWith('origin/')) git('fetch', '--quiet', 'origin')
  return git('rev-parse', '--short', to).trim()
}

/** Relative imports a file makes that the copy lacks but upstream has at `rev`. */
const missingImports = (file, text, rev) => {
  const found = []
  for (const [, spec] of text.matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
    const base = posix.join(posix.dirname(file), spec)
    const candidates = ['.ts', '.tsx', '/index.ts', '/index.tsx', ''].map((ext) => base + ext)
    if (candidates.some((c) => existsSync(join(PORT, c)))) continue
    const upstreamFile = candidates.find((c) => c && upstream(rev, c) !== null)
    if (upstreamFile) found.push(upstreamFile)
  }
  return found
}

const statusOrMerge = async (write) => {
  const to = resolveTarget()
  const from = config.commit
  console.log(`upstream ${config.upstreamPath}: ${from} → ${to}\n`)
  const { oneToOne, unmapped } = classify()
  const report = { merged: [], conflicted: [], deleted: [], unchanged: 0, added: [] }

  if (write) {
    rmSync(WORK, { recursive: true, force: true })
    mkdirSync(join(WORK, 'splits'), { recursive: true })
  }

  for (const file of oneToOne) {
    const base = upstream(from, file)
    const theirs = upstream(to, file)
    if (theirs === null) {
      report.deleted.push(file)
      continue
    }
    if (base === theirs) {
      report.unchanged++
      continue
    }
    if (!write) {
      report.merged.push(file)
      continue
    }
    const baseFile = join(WORK, 'base.tmp')
    const theirsFile = join(WORK, 'theirs.tmp')
    writeFileSync(baseFile, await format(base, file))
    writeFileSync(theirsFile, await format(theirs, file))
    let conflicts = 0
    try {
      execFileSync('git', [
        'merge-file',
        '-L',
        'add-in',
        '-L',
        `quoting ${from}`,
        '-L',
        `quoting ${to}`,
        join(PORT, file),
        baseFile,
        theirsFile,
      ])
    } catch (error) {
      conflicts = error.status
    }
    ;(conflicts > 0 ? report.conflicted : report.merged).push(
      conflicts > 0 ? `${file} (${conflicts})` : file,
    )
  }

  // Split sources and the add-in's replacements aren't merged: their upstream diff is written out
  // to be ported by hand into the files the add-in has in their place.
  const byHand = [
    ...Object.entries(config.splits),
    ...Object.entries(config.replaced).map(([file, why]) => [file, [`${file} (${why})`]]),
  ]
  const splitReport = []
  for (const [source, files] of byHand) {
    const base = upstream(from, source)
    const theirs = upstream(to, source)
    if (base === theirs) continue
    splitReport.push(
      `${source} → ${files.join(', ')}${theirs === null ? '  (DELETED upstream)' : ''}`,
    )
    if (!write || theirs === null) continue
    const stem = source.replaceAll('/', '__')
    const baseOut = join(WORK, 'splits', `${stem}.base`)
    const theirsOut = join(WORK, 'splits', `${stem}.theirs`)
    writeFileSync(baseOut, await format(base ?? '', source))
    writeFileSync(theirsOut, await format(theirs, source))
    let diff = ''
    try {
      execFileSync('git', ['diff', '--no-index', '-U5', baseOut, theirsOut], { encoding: 'utf8' })
    } catch (error) {
      diff = error.stdout
    }
    writeFileSync(join(WORK, 'splits', `${stem}.diff`), diff)
  }

  // Upstream modules the merged copy now imports and the copy lacks. Not copied: quoting's own
  // modules pull in quotes, pricing and the server, so each is a choice — port it, or cut the
  // import (the trimmed api.ts and estimate/types.ts are the usual places).
  if (write) {
    const importers = new Map()
    for (const file of walk(PORT)) {
      if (!/\.tsx?$/.test(file)) continue
      for (const needed of missingImports(file, readFileSync(join(PORT, file), 'utf8'), to)) {
        importers.set(needed, [...(importers.get(needed) ?? []), file])
      }
    }
    for (const [needed, by] of [...importers].sort())
      report.added.push(`${needed} ← ${by.join(', ')}`)
  }

  const lines = [
    `# Quoting sync ${from} → ${to}`,
    '',
    `Unchanged upstream: ${report.unchanged}`,
    '',
    `## ${write ? 'Merged cleanly' : 'Changed upstream (1:1)'} (${report.merged.length})`,
    ...report.merged.map((f) => `- ${f}`),
    '',
    `## Conflicts: resolve by hand (${report.conflicted.length})`,
    ...report.conflicted.map((f) => `- ${f}`),
    '',
    `## Split or replaced upstream: port .quoting-sync/splits/*.diff by hand (${splitReport.length})`,
    ...splitReport.map((f) => `- ${f}`),
    '',
    `## Deleted upstream: delete or keep deliberately (${report.deleted.length})`,
    ...report.deleted.map((f) => `- ${f}`),
    '',
    `## New upstream modules imported, not in the copy: port or cut (${report.added.length})`,
    ...report.added.map((f) => `- ${f}`),
    '',
    `## Unmapped: not upstream at ${from}, not in quoting-sync.json (${unmapped.length})`,
    ...unmapped.map((f) => `- ${f}`),
    '',
  ]
  console.log(lines.join('\n'))
  if (write) {
    writeFileSync(join(WORK, 'REPORT.md'), lines.join('\n'))
    rmSync(join(WORK, 'base.tmp'), { force: true })
    rmSync(join(WORK, 'theirs.tmp'), { force: true })
    console.log(`Report: ${relative(REPO, join(WORK, 'REPORT.md'))}`)
    console.log(`When done: node scripts/sync-quoting.mjs record --to ${to}`)
  }
}

/** The rules the port's cleanup applies (AGENTS.md TS-4..9), as far as a pattern can see them. */
const check = () => {
  const NEUTRAL =
    /^((?:[a-z-]+:)*)(text|bg|border(?:-[trblxy])?|ring|divide|placeholder|fill|stroke|outline)-(gray|white|black|slate)(?:-\d+)?(?:\/\d+)?$/
  const COLOURED_BG = /^bg-(?!gray|white|black|slate|transparent|zinc)[a-z]+-\d/
  const problems = []
  const allowed = new Set(config.checkAllow ?? [])
  const APP_SRC = join(ADDIN, 'app/src')
  // Keyed as the copy's own paths for its files, so a file isn't counted as using itself.
  const sources = new Map(
    walk(APP_SRC, APP_SRC)
      .filter((path) => /\.tsx?$/.test(path))
      .map((path) => [
        path.startsWith('quoting/') ? path.slice('quoting/'.length) : `../${path}`,
        readFileSync(join(APP_SRC, path), 'utf8'),
      ]),
  )
  for (const file of walk(PORT).sort()) {
    if (!/\.tsx?$/.test(file)) continue
    const text = readFileSync(join(PORT, file), 'utf8')
    const lines = text.split('\n')
    const flag = (line, rule, message) => {
      if (allowed.has(`${file} ${rule} ${message}`)) return
      problems.push(`${file}:${line + 1}  ${rule}  ${message}`)
    }
    if (/[A-Z_]/.test(posix.basename(file))) flag(0, 'TS-4', 'file name is not kebab-case')
    const isTest = /\.test\.tsx?$/.test(file)
    const props = []
    lines.forEach((line, i) => {
      if (/\bFC<\{/.test(line) || /^\s*}>\s*=\s*\(/.test(line))
        flag(i, 'TS-5', 'inline props type: name it Props / XProps')
      if (/^(export )?(default )?function [A-Z]/.test(line))
        flag(i, 'TS-5', 'function component: use an arrow function')
      const named = line.match(/^(export )?interface (\w*Props)\b/)
      if (named) props.push({ i, exported: Boolean(named[1]), name: named[2] })
      if (
        !isTest &&
        /<(select|textarea)[\s>]|<input(?![^>]*type="radio")[\s>]/.test(line) &&
        !/^\s*(\/\/|\*|\/\*)/.test(line)
      )
        flag(i, 'TS-6', 'native form control: use @toolpath/ui')
      if (/\bD-\d+\b/.test(line))
        flag(i, 'SPEC', "quoting spec reference: the add-in doesn't carry the specs")
      if (isTest) return
      for (const [, classes] of line.matchAll(
        /(?:className=|cn\(|clsx\(|['"`])([^'"`]*\b(?:gray|white|black|slate)\b[^'"`]*)/g,
      )) {
        const tokens = classes.split(/\s+/)
        if (tokens.some((t) => COLOURED_BG.test(t))) continue
        for (const token of tokens) {
          const m = token.match(NEUTRAL)
          if (!m || m[1].includes('dark:')) continue
          const utility = m[2]
          const hasDark = tokens.some(
            (t) =>
              t.startsWith(`${m[1]}dark:${utility}-`) || t.startsWith(`dark:${m[1]}${utility}-`),
          )
          if (!hasDark) flag(i, 'TS-9', `${token} has no dark: counterpart`)
        }
      }
    })
    const componentProps = new Set([...text.matchAll(/\bFC<(\w+)>/g)].map((m) => m[1]))
    const local = props.filter((p) => !p.exported && componentProps.has(p.name))
    if (local.length > 1)
      flag(local[1].i, 'TS-5', 'more than one local Props: move a component to its own file')
    for (const p of local)
      if (p.name !== 'Props') flag(p.i, 'TS-5', `local props named ${p.name}: name it Props`)
    if (/^<<<<<<< |^>>>>>>> /m.test(text)) flag(0, 'MERGE', 'conflict markers left in')
    // The port trims what the add-in doesn't use: an export nothing else names is dropped, or
    // kept as a local where its own file still uses it.
    if (isTest) continue
    for (const [, name] of text.matchAll(/^export (?:const|let|function|class|enum) (\w+)/gm)) {
      // An exported component's props are exported with it (TS-5), used or not.
      if (name.endsWith('Props')) continue
      const word = new RegExp(`\\b${name}\\b`)
      const elsewhere = [...sources].some(([path, other]) => path !== file && word.test(other))
      if (elsewhere) continue
      const line = lines.findIndex((each) => new RegExp(`^export \\w+ ${name}\\b`).test(each))
      const here = text.match(new RegExp(`\\b${name}\\b`, 'g')).length
      flag(
        line,
        'TRIM',
        here > 1 ? `${name}: used only here, drop export` : `${name}: unused, delete`,
      )
    }
  }
  console.log(problems.length === 0 ? 'quoting copy: clean' : problems.join('\n'))
  console.log(`\n${problems.length} problem(s)`)
  process.exitCode = problems.length === 0 ? 0 : 1
}

const record = () => {
  const to = option('--to')
  if (!to) throw new Error('record needs --to <rev>')
  const sha = git('rev-parse', '--short', to).trim()
  config.commit = sha
  config.syncedAt = new Date().toISOString().slice(0, 10)
  writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`)
  console.log(`quoting-sync.json: commit ${sha}`)
}

switch (command) {
  case 'status':
    await statusOrMerge(false)
    break
  case 'merge':
    await statusOrMerge(true)
    break
  case 'check':
    check()
    break
  case 'record':
    record()
    break
  default:
    console.log(
      readFileSync(fileURLToPath(import.meta.url), 'utf8')
        .split('\n')
        .slice(1, 14)
        .join('\n'),
    )
    process.exitCode = 1
}
