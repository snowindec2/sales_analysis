/**
 * category.js — 区域+品类维度分析模块
 * 
 * 面包屑导航、折叠树形表格、多选复选框、趋势图+表格渲染
 */
import { aggregateByMonth, aggregateByChild, getMonths, LEVEL_FIELDS, LEVEL_NAMES } from './data.js'
import { renderMainChart, renderSubChart, renderMultiLineChart, renderMultiSubChart, getMultiColor, formatNum, formatMonth } from './chart.js'

// 当前状态
let currentPath = []  // [{field, value, label}] (来自主筛选大类的全局基准路径)
let currentRegions = ['ALL']
let currentMetric = 'ssd2'

// 表格树形折叠与选中状态
let expandedNodeKeys = new Set()  // 展开行的 pathKey 集合
let selectedKeys = new Set()      // 已勾选的 pathKey 集合
let selectedNodeData = new Map()  // key -> { label, data (月份数组) }

export function initCategoryModule() {
    document.querySelectorAll('.metric-tab').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.metric-tab').forEach(b => b.classList.remove('active'))
            btn.classList.add('active')
            currentMetric = btn.dataset.metric
            updateChartsFromSelection()
            renderTable()
        })
    })
}

export function setCategoryRegions(regions) {
    currentRegions = regions
}

export function setCategoryPath(path) {
    currentPath = path
    // 基准路径变更时，清空选择和折叠状态
    selectedKeys.clear()
    selectedNodeData.clear()
    expandedNodeKeys.clear()
}

function getCategoryFilter() {
    const filter = {}
    for (const p of currentPath) {
        filter[p.field] = p.value
    }
    return filter
}

export function renderCategoryView() {
    renderBreadcrumb()
    renderTable()
    updateChartsFromSelection()
}

function renderBreadcrumb() {
    const container = document.getElementById('breadcrumb')
    container.innerHTML = ''

    const allItem = document.createElement('span')
    allItem.className = 'breadcrumb-item' + (currentPath.length === 0 ? ' current' : '')
    allItem.textContent = 'All'
    allItem.addEventListener('click', () => {
        // Only valid if they can click breadcrumbs to undo main.js dropdowns...
        // Actually main.js manages top filters, breadcrumbs here are just for display now.
        // Or if clicked, they do nothing unless we want to reset global select which is harder.
        // Let's just keep it static or rely on main.js logic (we'll leave the event, but they may use top filter anyway)
    })
    container.appendChild(allItem)

    currentPath.forEach((p, i) => {
        const sep = document.createElement('span')
        sep.className = 'breadcrumb-sep'
        sep.textContent = '›'
        container.appendChild(sep)

        const item = document.createElement('span')
        const isCurrent = i === currentPath.length - 1
        item.className = 'breadcrumb-item' + (isCurrent ? ' current' : '')
        item.textContent = p.label
        container.appendChild(item)
    })
}

function getSortedChildEntries(cache) {
    return [...cache.entries()].sort((a, b) => {
        const sumA = a[1].reduce((s, d) => s + d.salesAmount, 0)
        const sumB = b[1].reduce((s, d) => s + d.salesAmount, 0)
        return sumB - sumA
    })
}

function updateChartsFromSelection() {
    const months = getMonths()
    const baseFilter = getCategoryFilter()

    if (selectedKeys.size === 0) {
        // 无选中 → 显示当前层级汇总的单品类图
        const data = aggregateByMonth(currentRegions, baseFilter)
        renderMainChart('trend-chart', data)
        renderSubChart('sub-chart', data)
        return
    }

    if (selectedKeys.size === 1) {
        // 单个选中 → 显示包含额和件数的单品类主图 + 件单价子图
        const key = Array.from(selectedKeys)[0]
        const singleData = selectedNodeData.get(key).data
        renderMainChart('trend-chart', singleData)
        renderSubChart('sub-chart', singleData)
        return
    }

    // 多个选中 → 多品类对比图，仅显示选中的指标图表
    const multiData = new Map()
    let idx = 0
    for (const key of selectedKeys) {
        const node = selectedNodeData.get(key)
        const color = key === '__TOTAL__' ? '#1A1A2E' : getMultiColor(idx++)
        multiData.set(node.label, {
            data: node.data,
            color: color
        })
    }

    renderMultiLineChart('trend-chart', multiData, currentMetric, months)
    renderMultiSubChart('sub-chart', multiData, currentMetric, months)
}

function renderTable() {
    const months = getMonths()
    const baseFilter = getCategoryFilter()
    const baseLevel = currentPath.length

    const thead = document.getElementById('category-thead')
    let thHtml = '<tr><th>部门/品类</th>'
    months.forEach(m => {
        thHtml += `<th>${formatMonth(m)}</th>`
    })
    thHtml += '</tr>'
    thead.innerHTML = thHtml

    const tbody = document.getElementById('category-tbody')
    tbody.innerHTML = ''

    // =============== 渲染汇总行 (All) ===============
    const totalData = aggregateByMonth(currentRegions, baseFilter)
    const totalLabel = currentPath.length > 0 ? currentPath[currentPath.length - 1].label : 'All'
    let totalMax = 0
    totalData.forEach(d => {
        const val = getMetricValue(d, currentMetric)
        if (val > totalMax) totalMax = val
    })
    renderRow(tbody, '__TOTAL__', totalLabel, totalData, 0, false, false, months, true, totalMax)

    // =============== 渲染第一层子品类 ===============
    if (baseLevel < LEVEL_FIELDS.length) {
        const childMap = aggregateByChild(currentRegions, baseFilter, baseLevel)
        const entries = getSortedChildEntries(childMap)
        entries.forEach(([childName, childData]) => {
            const childFilter = { ...baseFilter, [LEVEL_FIELDS[baseLevel]]: childName }
            const pathArr = [{ field: LEVEL_FIELDS[baseLevel], value: childName, label: childName }]
            renderNode(tbody, pathArr, baseLevel, childName, childData, childFilter, months, 1)
        })
    }
}

/**
 * 递归渲染节点
 * @param {HTMLElement} tbody 表格body
 * @param {Array} pathArr 路径数组
 * @param {Number} aggLevel 当前聚合的层级深度
 * @param {String} name 节点名称
 * @param {Array} data 月份数据
 * @param {Object} filter 用于查询子项的过滤条件
 * @param {Array} months 月份数组
 * @param {Number} indent 缩进层级
 */
function renderNode(tbody, pathArr, aggLevel, name, data, filter, months, indent) {
    const key = pathArr.map(p => p.value).join('|')
    const hasChildren = aggLevel < LEVEL_FIELDS.length - 1
    const isExpanded = expandedNodeKeys.has(key)

    renderRow(tbody, key, name, data, indent, hasChildren, isExpanded, months, false)

    if (isExpanded && hasChildren) {
        const childMap = aggregateByChild(currentRegions, filter, aggLevel + 1)
        const entries = getSortedChildEntries(childMap)
        entries.forEach(([childName, childData]) => {
            const childFilter = { ...filter, [LEVEL_FIELDS[aggLevel + 1]]: childName }
            const childPathArr = [...pathArr, { field: LEVEL_FIELDS[aggLevel + 1], value: childName, label: childName }]
            renderNode(tbody, childPathArr, aggLevel + 1, childName, childData, childFilter, months, indent + 1)
        })
    }
}

/**
 * 渲染单行数据
 */
function renderRow(tbody, key, label, monthData, indent, hasChildren, isExpanded, months, isTotal) {
    const row = document.createElement('tr')
    if (isTotal) row.className = 'row-total'

    const isChecked = selectedKeys.has(key)
    if (isChecked) row.classList.add('row-checked')

    let color = 'transparent'
    if (isChecked) {
        if (key === '__TOTAL__') {
            color = '#1A1A2E'
        } else {
            let idx = 0
            for (const k of selectedKeys) {
                if (k === '__TOTAL__') continue
                if (k === key) break
                idx++
            }
            color = getMultiColor(idx)
        }
    }

    // 使用 inline style 精确控制缩进 (基础 padding-left 12px, 每缩进一级加 16px)
    let paddingLeft = isTotal ? 12 : 12 + 16 * indent
    let rowHtml = `<td style="padding-left: ${paddingLeft}px;"><span class="row-name">`

    // 复选框
    const dotStyle = isChecked ? `border-color:${color};background:${color}` : ''
    rowHtml += `<label class="row-checkbox-wrap" style="margin-right:6px"><input type="checkbox" class="row-checkbox" ${isChecked ? 'checked' : ''} /><span class="row-checkbox-dot" style="${dotStyle}"></span></label>`

    // 折叠展开箭头
    if (hasChildren) {
        rowHtml += `<span class="row-toggle" style="margin-right:4px;">${isExpanded ? '▼' : '▶'}</span>`
    } else if (!isTotal) {
        rowHtml += `<span style="width:16px;margin-right:4px;display:inline-block"></span>`
    }

    // 文本内容
    if (isTotal) {
        rowHtml += `<strong>${escapeHtml(label)}</strong>`
    } else {
        rowHtml += `<span class="row-label ${hasChildren ? 'row-drilldown' : ''}">${escapeHtml(label)}</span>`
    }
    rowHtml += `</span></td>`

    // 数据列
    const monthMap = new Map()
    monthData.forEach(d => monthMap.set(d.month, d))

    // 计算单行的横向最大值和最小值用于区间的动态热力图分布
    let rowMaxVal = -Infinity;
    let rowMinVal = Infinity;
    monthData.forEach(d => {
        const val = getMetricValue(d, currentMetric)
        if (val > rowMaxVal) rowMaxVal = val
        if (val < rowMinVal && val > 0) rowMinVal = val
    })
    if (rowMaxVal === -Infinity) rowMaxVal = 0;
    if (rowMinVal === Infinity) rowMinVal = 0;
    const valRange = rowMaxVal - rowMinVal;

    months.forEach(m => {
        const d = monthMap.get(m)
        if (d) {
            const val = getMetricValue(d, currentMetric)
            let bgStyle = ''
            if (val > 0) {
                if (valRange > 0) {
                    // 区间归一化 p 在 0 ~ 1 之间
                    const pct = (val - rowMinVal) / valRange;
                    // 更浅、差异更平滑的渐变：最浅处 98%，最深处 78%
                    const lightness = 98 - (pct * 20);
                    bgStyle = `background-color: hsl(225, 100%, ${lightness}%);`
                } else if (val > 0) {
                    // 只有单个值或者每个月数值都绝对一样的情况
                    bgStyle = `background-color: hsl(225, 100%, 90%);`
                }
            }
            rowHtml += `<td style="${bgStyle}">${renderCellContent(d, monthMap)}</td>`
        } else {
            rowHtml += '<td>-</td>'
        }
    })

    row.innerHTML = rowHtml

    // 绑定复选框事件
    const checkbox = row.querySelector('.row-checkbox')
    checkbox.addEventListener('change', (e) => {
        if (e.target.checked) {
            selectedKeys.add(key)
            selectedNodeData.set(key, { label, data: monthData })
        } else {
            selectedKeys.delete(key)
            selectedNodeData.delete(key)
        }
        updateChartsFromSelection()
        renderTable() // 重新渲染表格以更新所有复选框颜色
    })

    // 绑定折叠/展开事件
    const toggleFunc = () => {
        if (!hasChildren) return
        if (isExpanded) {
            expandedNodeKeys.delete(key)
        } else {
            expandedNodeKeys.add(key)
        }
        renderTable()
    }

    const toggleIcon = row.querySelector('.row-toggle')
    if (toggleIcon) toggleIcon.addEventListener('click', toggleFunc)

    const labelSpan = row.querySelector('.row-label.row-drilldown')
    if (labelSpan) labelSpan.addEventListener('click', toggleFunc)

    tbody.appendChild(row)
}

function renderCellContent(d, monthMap) {
    const primary = getMetricValue(d, currentMetric)

    // 计算同比 YoY
    let yoyHtml = ''
    if (monthMap && d.month) {
        let lastYearMonth = ''
        if (d.month.includes('-')) {
            const [year, mo] = d.month.split('-')
            lastYearMonth = `${parseInt(year, 10) - 1}-${mo}`
        } else if (d.month.includes('/')) {
            const [year, mo] = d.month.split('/')
            lastYearMonth = `${parseInt(year, 10) - 1}/${mo}`
        } else if (d.month.length === 6) {
            const year = d.month.substring(0, 4)
            const mo = d.month.substring(4, 6)
            lastYearMonth = `${parseInt(year, 10) - 1}${mo}`
        }

        const lastYearD = monthMap.get(lastYearMonth)
        if (lastYearD) {
            const lastVal = getMetricValue(lastYearD, currentMetric)
            if (lastVal > 0) {
                const yoy = ((primary - lastVal) / lastVal) * 100
                const color = yoy > 0 ? '#b91c1c' : '#15803d' // 更深的红和绿，增加对比度
                const sign = yoy > 0 ? '↑' : '↓'
                yoyHtml = `<span style="color:${color}; font-size:9px; margin-left:2px; font-weight:700; font-family:var(--font-mono, monospace);">
                    ${sign}${Math.abs(yoy).toFixed(1)}%
                </span>`
            }
        }
    }

    let subInfo = ''
    if (currentMetric === 'ssd2') {
        subInfo = `${formatNum(d.dailyQty, 1)} / ${formatNum(d.unitPrice, 1)}`
    } else if (currentMetric === 'unit_price') {
        subInfo = `${formatNum(d.ssd2, 1)} / ${formatNum(d.dailyQty, 1)}`
    } else {
        subInfo = `${formatNum(d.ssd2, 1)} / ${formatNum(d.unitPrice, 1)}`
    }

    return `<span class="cell-value">${formatNum(primary, 1)}${yoyHtml}</span><span class="cell-sub">${subInfo}</span>`
}

function getMetricValue(d, metric) {
    switch (metric) {
        case 'ssd2': return d.ssd2
        case 'unit_price': return d.unitPrice
        case 'daily_qty': return d.dailyQty
        default: return d.ssd2
    }
}

function escapeHtml(str) {
    const div = document.createElement('div')
    div.textContent = str
    return div.innerHTML
}

export function getCurrentPath() {
    return currentPath
}
