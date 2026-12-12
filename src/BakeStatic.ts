import type { AstNode, Expr, FuncLet, MatchArm, TemplateMode } from './Ast.js';
import { parseTemplate } from './Parser.js';
import { escapeHtml, resolvePath, stringify } from './Runtime.js';

export function bakeStaticExprs(
    source: string,
    data: Record<string, unknown>,
    mode: TemplateMode = 'html',
): string {
    const nodes = parseTemplate(source);
    const baked = nodes.map((node) => bakeNode(node, data));
    return formatNodes(baked, mode);
}

function bakeNode(node: AstNode, data: Record<string, unknown>): AstNode {
    switch (node.kind) {
        case 'text':
            return node;
        case 'print':
            return {
                ...node,
                expression: bakeExpr(node.expression, data),
            };
        case 'let':
            return {
                ...node,
                expression: bakeExpr(node.expression, data),
            };
        case 'if':
            return {
                ...node,
                branches: node.branches.map((branch) => ({
                    condition: branch.condition === null ? null : bakeExpr(branch.condition, data),
                    body: branch.body.map((item) => bakeNode(item, data)),
                })),
            };
        case 'for':
            return {
                ...node,
                expression: bakeExpr(node.expression, data),
                body: node.body.map((item) => bakeNode(item, data)),
            };
        case 'forRange':
            return {
                ...node,
                from: bakeExpr(node.from, data),
                to: bakeExpr(node.to, data),
                body: node.body.map((item) => bakeNode(item, data)),
            };
        case 'match':
            return {
                ...node,
                expression: bakeExpr(node.expression, data),
                arms: node.arms.map((arm) => ({
                    value: arm.value === null ? null : bakeExpr(arm.value, data),
                    body: arm.body.map((item) => bakeNode(item, data)),
                })),
            };
        case 'func':
            return {
                ...node,
                lets: node.lets.map((item) => bakeFuncLet(item, data)),
                body: bakeExpr(node.body, data),
            };
        case 'sub':
            return {
                ...node,
                body: node.body.map((item) => bakeNode(item, data)),
            };
        case 'invoke':
            return {
                ...node,
                args: node.args.map((arg) => bakeExpr(arg, data)),
            };
    }
}

function bakeFuncLet(item: FuncLet, data: Record<string, unknown>): FuncLet {
    return {
        name: item.name,
        expression: bakeExpr(item.expression, data),
    };
}

function bakeExpr(expr: Expr, data: Record<string, unknown>): Expr {
    switch (expr.kind) {
        case 'number':
        case 'string':
        case 'boolean':
        case 'null':
            return expr;
        case 'path':
            if (expr.stage === 'static') {
                return literalFromValue(resolveStatic(data, expr.parts, expr.meta), expr.parts);
            }
            return expr;
        case 'call':
            return {
                ...expr,
                args: expr.args.map((arg) => bakeExpr(arg, data)),
            };
        case 'unary':
            return {
                ...expr,
                argument: bakeExpr(expr.argument, data),
            };
        case 'binary':
            return {
                ...expr,
                left: bakeExpr(expr.left, data),
                right: bakeExpr(expr.right, data),
            };
        case 'pipe':
            return {
                ...expr,
                value: bakeExpr(expr.value, data),
                args: expr.args.map((arg) => bakeExpr(arg, data)),
            };
        case 'ifValue':
            return {
                ...expr,
                condition: bakeExpr(expr.condition, data),
                then: bakeExpr(expr.then, data),
                else: bakeExpr(expr.else, data),
            };
        case 'matchValue':
            return {
                ...expr,
                expression: bakeExpr(expr.expression, data),
                arms: expr.arms.map((arm) => ({
                    pattern: arm.pattern === null ? null : bakeExpr(arm.pattern, data),
                    body: bakeExpr(arm.body, data),
                })),
            };
        case 'forValue':
            return {
                ...expr,
                expression: bakeExpr(expr.expression, data),
                body: bakeExpr(expr.body, data),
                ...(expr.start === undefined ? {} : { start: bakeExpr(expr.start, data) }),
            };
        case 'rangeValue':
            return {
                ...expr,
                from: bakeExpr(expr.from, data),
                to: bakeExpr(expr.to, data),
                body: bakeExpr(expr.body, data),
                ...(expr.start === undefined ? {} : { start: bakeExpr(expr.start, data) }),
            };
    }
}

function resolveStatic(
    data: Record<string, unknown>,
    parts: string[],
    meta: string | undefined,
): unknown {
    if (meta !== undefined) {
        throw new Error(`Static path "@${parts.join('.')}" cannot use meta ":${meta}"`);
    }
    const value = resolvePath(data, parts);
    if (value === undefined) {
        throw new Error(`Missing static var "@${parts.join('.')}"`);
    }
    return value;
}

function literalFromValue(value: unknown, parts: string[]): Expr {
    if (value === null) return { kind: 'null' };
    if (typeof value === 'string') return { kind: 'string', value };
    if (typeof value === 'number' && Number.isFinite(value)) return { kind: 'number', value };
    if (typeof value === 'boolean') return { kind: 'boolean', value };
    throw new Error(
        `Static var "@${parts.join('.')}" must be string, number, boolean, or null`,
    );
}

function formatNodes(nodes: AstNode[], mode: TemplateMode): string {
    return nodes.map((node) => formatNode(node, mode)).join('');
}

function formatNode(node: AstNode, mode: TemplateMode): string {
    switch (node.kind) {
        case 'text':
            return node.value;
        case 'print':
            return formatPrint(node.expression, node.raw, mode);
        case 'let':
            return `{let $${node.name} = ${formatExpr(node.expression)}}`;
        case 'if':
            return formatIf(node, mode);
        case 'for':
            return formatFor(node, mode);
        case 'forRange':
            return formatForRange(node, mode);
        case 'match':
            return formatMatch(node, mode);
        case 'func':
            return formatFunc(node);
        case 'sub':
            return `{sub ${node.name}(${node.params.map((param) => `$${param}`).join(', ')})}${formatNodes(node.body, mode)}{/sub}`;
        case 'invoke':
            return `{${node.name}(${node.args.map((arg) => formatExpr(arg)).join(', ')})}`;
    }
}

function formatPrint(expression: Expr, raw: boolean, mode: TemplateMode): string {
    if (isPureLiteral(expression)) {
        const text = stringifyLiteral(expression);
        if (raw || mode === 'text') {
            return text;
        }
        return escapeHtml(text);
    }
    const body = formatExpr(expression);
    if (raw) {
        return `{!${body}}`;
    }
    if (expression.kind === 'path' && expression.stage !== 'static') {
        return `{$${formatPathBody(expression)}}`;
    }
    return `{=${body}}`;
}

function formatIf(node: Extract<AstNode, { kind: 'if' }>, mode: TemplateMode): string {
    const parts: string[] = [];
    node.branches.forEach((branch, index) => {
        if (branch.condition === null) {
            parts.push(`{else}${formatNodes(branch.body, mode)}`);
        } else if (index === 0) {
            parts.push(`{if ${formatExpr(branch.condition)}}${formatNodes(branch.body, mode)}`);
        } else {
            parts.push(`{elif ${formatExpr(branch.condition)}}${formatNodes(branch.body, mode)}`);
        }
    });
    parts.push('{/if}');
    return parts.join('');
}

function formatFor(node: Extract<AstNode, { kind: 'for' }>, mode: TemplateMode): string {
    const header =
        node.key === undefined
            ? `{for $${node.name} in ${formatExpr(node.expression)}}`
            : `{for $${node.key}, $${node.name} in ${formatExpr(node.expression)}}`;
    return `${header}${formatNodes(node.body, mode)}{/for}`;
}

function formatForRange(node: Extract<AstNode, { kind: 'forRange' }>, mode: TemplateMode): string {
    const direction = node.down ? 'downto' : 'to';
    return `{for $${node.name} = ${formatExpr(node.from)} ${direction} ${formatExpr(node.to)}}${formatNodes(node.body, mode)}{/for}`;
}

function formatMatch(node: Extract<AstNode, { kind: 'match' }>, mode: TemplateMode): string {
    const arms = node.arms.map((arm: MatchArm) => {
        const pattern = arm.value === null ? '_' : formatExpr(arm.value);
        return `{with ${pattern}}${formatNodes(arm.body, mode)}{/with}`;
    }).join('');
    return `{match ${formatExpr(node.expression)}}${arms}{/match}`;
}

function formatFunc(node: Extract<AstNode, { kind: 'func' }>): string {
    const params = node.params.map((param) => `$${param}`).join(', ');
    const lets = node.lets.map((item) => `let $${item.name} = ${formatExpr(item.expression)}`).join(' ');
    const prefix = lets === '' ? '' : `${lets} `;
    return `{func ${node.name}(${params}) -> ${prefix}${formatExpr(node.body)}}`;
}

export function formatExpr(expr: Expr): string {
    switch (expr.kind) {
        case 'number':
            return String(expr.value);
        case 'string':
            return JSON.stringify(expr.value);
        case 'boolean':
            return expr.value ? 'true' : 'false';
        case 'null':
            return 'nil';
        case 'path':
            return formatPath(expr);
        case 'call':
            return `${expr.name}(${expr.args.map((arg) => formatExpr(arg)).join(', ')})`;
        case 'unary':
            return `${expr.op}${formatExpr(expr.argument)}`;
        case 'binary':
            return `${formatExpr(expr.left)} ${expr.op} ${formatExpr(expr.right)}`;
        case 'pipe': {
            const args = expr.args.map((arg) => formatExpr(arg)).join(' ');
            const suffix = args === '' ? '' : ` ${args}`;
            return `${formatExpr(expr.value)} |> ${expr.name}${suffix}`;
        }
        case 'ifValue':
            return `if ${formatExpr(expr.condition)} then ${formatExpr(expr.then)} else ${formatExpr(expr.else)}`;
        case 'matchValue': {
            const arms = expr.arms.map((arm) => {
                const pattern = arm.pattern === null ? '_' : formatExpr(arm.pattern);
                return `with ${pattern} -> ${formatExpr(arm.body)}`;
            }).join(' ');
            return `match ${formatExpr(expr.expression)} ${arms}`;
        }
        case 'forValue': {
            if (expr.start !== undefined && expr.acc !== undefined) {
                return `for $${expr.name} in ${formatExpr(expr.expression)} start ${formatExpr(expr.start)} with $${expr.acc} -> ${formatExpr(expr.body)}`;
            }
            return `for $${expr.name} in ${formatExpr(expr.expression)} -> ${formatExpr(expr.body)}`;
        }
        case 'rangeValue': {
            const direction = expr.down ? 'downto' : 'to';
            if (expr.start !== undefined && expr.acc !== undefined) {
                return `for $${expr.name} = ${formatExpr(expr.from)} ${direction} ${formatExpr(expr.to)} start ${formatExpr(expr.start)} with $${expr.acc} -> ${formatExpr(expr.body)}`;
            }
            return `for $${expr.name} = ${formatExpr(expr.from)} ${direction} ${formatExpr(expr.to)} -> ${formatExpr(expr.body)}`;
        }
    }
}

function formatPath(expr: Extract<Expr, { kind: 'path' }>): string {
    const sigil = expr.stage === 'static' ? '@' : '$';
    const meta = expr.meta === undefined ? '' : `:${expr.meta}`;
    return `${sigil}${expr.parts.join('.')}${meta}`;
}

function formatPathBody(expr: Extract<Expr, { kind: 'path' }>): string {
    const meta = expr.meta === undefined ? '' : `:${expr.meta}`;
    return `${expr.parts.join('.')}${meta}`;
}

function isPureLiteral(expr: Expr): boolean {
    return expr.kind === 'number'
        || expr.kind === 'string'
        || expr.kind === 'boolean'
        || expr.kind === 'null';
}

function stringifyLiteral(expr: Expr): string {
    if (expr.kind === 'string') return expr.value;
    if (expr.kind === 'number') return String(expr.value);
    if (expr.kind === 'boolean') return expr.value ? 'true' : 'false';
    if (expr.kind === 'null') return '';
    return stringify(expr);
}
