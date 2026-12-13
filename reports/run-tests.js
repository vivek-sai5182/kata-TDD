const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const TMP_DIR = path.join(__dirname, 'tmp')
const REPORT_PATH = path.join(__dirname, 'test-reports.json')
const TIMEOUT_MS = 5 * 60 * 1000

const FOLDERS = {
    backend: {
        cwd: path.join(ROOT, 'backend'),
        testDir: path.join(ROOT, 'backend', 'tests'),
        flags: '',
        env: {},
    },
    frontend: {
        cwd: path.join(ROOT, 'frontend'),
        testDir: path.join(ROOT, 'frontend', 'src', 'tests'),
        flags: '--watchAll=false',
        env: { CI: 'true' },
    },
}

const toPosix = (p) => p.split(path.sep).join('/')

// Finds every *.test.js / *.test.jsx file in the folder
const findTestFiles = (dir) => {
    if (!fs.existsSync(dir)) return []
    return fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((entry) => {
            const full = path.join(dir, entry.name)
            if (entry.isDirectory()) return findTestFiles(full)
            return /\.test\.(js|jsx)$/.test(entry.name) ? [full] : []
        })
        .sort()
}

// Runs one file with npm test and reads the counts from Jest's JSON output
const runFile = (folder, file, index) => {
    const relative = toPosix(path.relative(folder.cwd, file))
    const outFile = path.join(TMP_DIR, `${index}.json`)
    const flags = [folder.flags, relative, '--json', `--outputFile="${outFile}"`]
        .filter(Boolean)
        .join(' ')

    const started = Date.now()
    const proc = spawnSync(`npm test -- ${flags}`, {
        cwd: folder.cwd,
        env: { ...process.env, ...folder.env },
        encoding: 'utf8',
        shell: true,
        timeout: TIMEOUT_MS,
        maxBuffer: 64 * 1024 * 1024,
    })
    const durationMs = Date.now() - started

    let json = null
    if (fs.existsSync(outFile)) {
        try {
            json = JSON.parse(fs.readFileSync(outFile, 'utf8'))
        } catch {
            json = null
        }
    }

    const result = json?.testResults?.[0]
    const tests = (result?.assertionResults ?? []).map((t) => ({
        name: t.fullName,
        status: t.status,
        error: t.failureMessages?.length ? t.failureMessages.join('\n') : null,
    }))

    const counts = {
        testCases: tests.length,
        passed: tests.filter((t) => t.status === 'passed').length,
        failed: tests.filter((t) => t.status === 'failed').length,
        skipped: tests.filter((t) => ['pending', 'skipped', 'todo'].includes(t.status)).length,
    }

    // Jest produced no results file, so show the raw output to find out why
    if (!result) {
        const output = (proc.stdout || '') + (proc.stderr || '')
        console.log(`  ! No results for ${relative}. Output:\n${output.slice(-2000)}`)
        return {
            file: relative,
            status: 'error',
            durationMs,
            exitCode: proc.status,
            ...counts,
            tests,
            error: output.slice(-4000) || 'No output from test run',
        }
    }

    const status = tests.length === 0 ? 'no-tests' : result.status
    return {
        file: relative,
        status,
        durationMs,
        exitCode: proc.status,
        ...counts,
        tests,
        error: result.message || null,
    }
}

const runFolder = (name, folder) => {
    const files = findTestFiles(folder.testDir)
    console.log(`\n[${name}] ${toPosix(path.relative(ROOT, folder.testDir))}: ${files.length} test file(s)`)

    let index = 0
    const results = files.map((file) => {
        const r = runFile(folder, file, index++)
        console.log(
            `  ${r.status.padEnd(9)} ${r.file}  cases: ${r.testCases}, passed: ${r.passed}, failed: ${r.failed}, skipped: ${r.skipped}`
        )
        return r
    })

    const sum = (key) => results.reduce((total, r) => total + r[key], 0)
    return {
        folder: toPosix(path.relative(ROOT, folder.testDir)),
        testFiles: results.length,
        testCases: sum('testCases'),
        passed: sum('passed'),
        failed: sum('failed'),
        skipped: sum('skipped'),
        filesWithErrors: results.filter((r) => r.status === 'error').length,
        files: results,
    }
}

const main = () => {
    // Optional: node reports/run-tests.js --only=backend
    const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length)

    fs.mkdirSync(TMP_DIR, { recursive: true })

    const report = { generatedAt: new Date().toISOString() }
    for (const [name, folder] of Object.entries(FOLDERS)) {
        if (only && only !== name) continue
        report[name] = runFolder(name, folder)
    }

    const folders = Object.values(report).filter((v) => typeof v === 'object')
    const total = (key) => folders.reduce((t, f) => t + f[key], 0)
    report.total = {
        testFiles: total('testFiles'),
        testCases: total('testCases'),
        passed: total('passed'),
        failed: total('failed'),
        skipped: total('skipped'),
        filesWithErrors: total('filesWithErrors'),
    }

    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2))
    fs.rmSync(TMP_DIR, { recursive: true, force: true })

    console.log(`\nReport written to ${REPORT_PATH}`)
    console.log(
        `Total: ${report.total.testFiles} files, ${report.total.testCases} cases, ` +
            `${report.total.passed} passed, ${report.total.failed} failed, ${report.total.skipped} skipped`
    )

    process.exit(report.total.failed > 0 || report.total.filesWithErrors > 0 ? 1 : 0)
}

main()