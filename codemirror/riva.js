/**
 * CodeMirror 5 mode for Riva templates (works with EasyMDE).
 *
 * Peer deps (CodeMirror 5):
 *   - codemirror
 *   - codemirror/addon/mode/overlay
 *   - codemirror/mode/htmlmixed/htmlmixed
 *     (pulls in xml / javascript / css modes)
 *
 * EasyMDE example:
 *
 *   import CodeMirror from 'codemirror'
 *   import 'codemirror/addon/mode/overlay.js'
 *   import 'codemirror/mode/htmlmixed/htmlmixed.js'
 *   import EasyMDE from 'easymde'
 *   import { registerRivaMode } from '@kingmakersas/riva/codemirror'
 *   import '@kingmakersas/riva/codemirror/riva.css'
 *
 *   registerRivaMode(CodeMirror)
 *
 *   const editor = new EasyMDE({
 *     element: document.getElementById('template'),
 *     spellChecker: false,
 *     toolbar: false,
 *   })
 *   editor.codemirror.setOption('mode', 'riva')
 */

const KEYWORDS = new Set([
    'let',
    'for',
    'if',
    'elif',
    'else',
    'match',
    'with',
    'func',
    'sub',
    'in',
    'to',
    'downto',
    'then',
    'start',
    'true',
    'false',
    'nil',
    'null',
])

const META_SUFFIX = /^(?:index|key|isFirst|isLast|isOdd|isEven)\b/

function defineRivaMode(CodeMirror) {
    if (CodeMirror.modes.riva) {
        return
    }

    CodeMirror.defineMode('riva-tags', () => {
        function tokenBase(stream, state) {
            if (state.inBlockComment) {
                if (stream.match('*#')) {
                    state.inBlockComment = false
                    return 'comment'
                }
                stream.next()
                return 'comment'
            }

            if (stream.match('#*')) {
                state.inBlockComment = true
                return 'comment'
            }

            if (stream.peek() === '#') {
                stream.next()
                while (stream.eol() === false && stream.peek() !== '}') {
                    stream.next()
                }
                return 'comment'
            }

            if (stream.match('|>') || stream.match('->')) {
                return 'operator'
            }

            if (stream.match(/==|<>|!=|<=|>=/)) {
                return 'operator'
            }

            const quote = stream.peek()
            if (quote === '"' || quote === "'") {
                stream.next()
                let escaped = false
                while (stream.peek() != null) {
                    const ch = stream.next()
                    if (escaped === false && ch === quote) {
                        break
                    }
                    escaped = escaped === false && ch === '\\'
                }
                return 'string'
            }

            if (stream.match(/\$[A-Za-z_][A-Za-z0-9_]*/)) {
                if (stream.peek() === ':') {
                    const colonPos = stream.pos
                    stream.next()
                    if (stream.match(META_SUFFIX) === null) {
                        stream.pos = colonPos
                    }
                }
                while (stream.match(/\.[A-Za-z_][A-Za-z0-9_]*/)) {
                    // property path
                }
                return 'variable-2'
            }

            if (stream.match(/@[A-Za-z_][A-Za-z0-9_]*/)) {
                while (stream.match(/\.[A-Za-z_][A-Za-z0-9_]*/)) {
                    // property path
                }
                return 'variable-3'
            }

            if (stream.match(/[A-Za-z_][A-Za-z0-9_]*/)) {
                const word = stream.current()
                if (KEYWORDS.has(word)) {
                    return 'keyword'
                }
                if (stream.match(/^\s*\(/, false)) {
                    return 'builtin'
                }
                return 'variable'
            }

            if (stream.match(/\d+(?:\.\d+)?/)) {
                return 'number'
            }

            if (stream.match(/[+\-*/%<>=!,.()]/)) {
                return 'operator'
            }

            stream.next()
            return null
        }

        return {
            startState() {
                return { inBlockComment: false }
            },
            token: tokenBase,
        }
    })

    CodeMirror.defineMode('riva', (config, parserConfig) => {
        const htmlMode = CodeMirror.getMode(config, {
            ...(parserConfig || {}),
            name: 'htmlmixed',
        })
        const tagMode = CodeMirror.getMode(config, 'riva-tags')

        return CodeMirror.overlayMode(htmlMode, {
            startState() {
                return {
                    inTag: false,
                    inMarkupComment: false,
                    tagState: CodeMirror.startState(tagMode),
                }
            },
            copyState(state) {
                return {
                    inTag: state.inTag,
                    inMarkupComment: state.inMarkupComment,
                    tagState: CodeMirror.copyState(tagMode, state.tagState),
                }
            },
            token(stream, state) {
                if (state.inMarkupComment) {
                    if (stream.match('*#}')) {
                        state.inMarkupComment = false
                        return 'comment'
                    }
                    stream.next()
                    return 'comment'
                }

                if (stream.match('{#*', false)) {
                    stream.match('{#*')
                    state.inMarkupComment = true
                    return 'comment'
                }

                if (state.inTag) {
                    if (stream.eat('}')) {
                        state.inTag = false
                        state.tagState = CodeMirror.startState(tagMode)
                        return 'bracket'
                    }
                    return tagMode.token(stream, state.tagState)
                }

                if (stream.match('{', false)) {
                    const after = stream.string.charAt(stream.pos + 1)
                    if (
                        after === '$'
                        || after === '@'
                        || after === '='
                        || after === '!'
                        || after === '/'
                        || after === '#'
                        || /[A-Za-z_]/.test(after)
                    ) {
                        stream.next()
                        state.inTag = true
                        state.tagState = CodeMirror.startState(tagMode)
                        return 'bracket'
                    }
                }

                // Always advance at least one char (plain `{` in CSS, etc.).
                // Breaking on `{` without consuming caused "failed to advance stream".
                if (stream.eol()) {
                    return null
                }
                stream.next()
                while (stream.eol() === false) {
                    if (stream.match('{#*', false) || stream.match('{', false)) {
                        break
                    }
                    stream.next()
                }
                return null
            },
        }, true)
    })

    CodeMirror.defineMIME('text/x-riva', 'riva')
    CodeMirror.defineMIME('text/x-rhtml', 'riva')
}

if (typeof window !== 'undefined' && window.CodeMirror) {
    defineRivaMode(window.CodeMirror)
}

export function registerRivaMode(CodeMirror) {
    defineRivaMode(CodeMirror)
}

export default registerRivaMode
