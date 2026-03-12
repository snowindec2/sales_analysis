/**
 * product.js — 区域+产品维度分析模块
 * 
 * 品类筛选 → 产品列表表格 → 点击展开趋势图
 */
import { getProductList, getMonths } from './data.js'
import { renderProductChart, renderSubChart, formatNum, formatMonth } from './chart.js'

let currentRegions = ['ALL']
let currentCategoryFilter = {}
let productData = []
let currentSort = 'sales_desc'

// 月份对比状态
let compareMonthA = ''
let compareMonthB = ''
let compareActive = false

/**
 * 初始化产品分析模块
 */
export function initProductModule() {
    // 搜索框
    const searchInput = document.getElementById('product-search')
    let searchTimer = null
    searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer)
        searchTimer = setTimeout(() => renderProductTable(), 300)
    })

    // 排序
    document.getElementById('product-sort').addEventListener('change', (e) => {
        currentSort = e.target.value
        if (!currentSort.startsWith('month_') && !currentSort.startsWith('diff_')) {
            // 如果切回默认排序，移除动态加的按月排序选项
            const dynamicOpt = e.target.querySelector('.dynamic-sort')
            if (dynamicOpt) {
                dynamicOpt.remove()
            }
        }
        renderProductTable()
    })

    // 弹窗关闭
    document.getElementById('modal-close').addEventListener('click', closeModal)
    document.querySelector('.modal-overlay').addEventListener('click', closeModal)

    // ESC关闭
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeModal()
    })

    // 对比功能
    document.getElementById('compare-apply-btn').addEventListener('click', () => {
        const a = document.getElementById('compare-month-a').value
        const b = document.getElementById('compare-month-b').value
        if (!a || !b || a === b) {
            alert('请选择两个不同的月份进行对比')
            return
        }
        compareMonthA = a
        compareMonthB = b
        compareActive = true
        currentSort = 'diff_desc'
        document.getElementById('compare-clear-btn').style.display = 'inline-block'

        // 在排序下拉框里添加/更新差值排序选项
        const select = document.getElementById('product-sort')
        let diffOpt = select.querySelector('.dynamic-sort')
        if (!diffOpt) {
            diffOpt = document.createElement('option')
            diffOpt.className = 'dynamic-sort'
            select.insertBefore(diffOpt, select.firstChild)
        }
        diffOpt.value = 'diff_desc'
        diffOpt.textContent = `差值降序 (${formatMonth(b)} - ${formatMonth(a)})`
        select.value = 'diff_desc'

        renderProductTable()
    })

    // 清除对比
    document.getElementById('compare-clear-btn').addEventListener('click', () => {
        compareActive = false
        compareMonthA = ''
        compareMonthB = ''
        currentSort = 'sales_desc'
        document.getElementById('compare-month-a').value = ''
        document.getElementById('compare-month-b').value = ''
        document.getElementById('compare-clear-btn').style.display = 'none'
        // 移除动态选项
        const select = document.getElementById('product-sort')
        const diffOpt = select.querySelector('.dynamic-sort')
        if (diffOpt) diffOpt.remove()
        select.value = 'sales_desc'

        renderProductTable()
    })
}

/**
 * 填充月份对比选择器（数据加载后调用）
 */
function populateCompareSelects() {
    const months = getMonths()
    const selA = document.getElementById('compare-month-a')
    const selB = document.getElementById('compare-month-b')
    const prevA = selA.value
    const prevB = selB.value

    selA.innerHTML = '<option value="">月份A</option>'
    selB.innerHTML = '<option value="">月份B</option>'
    months.forEach(m => {
        const formatted = formatMonth(m)
        selA.innerHTML += `<option value="${m}">${formatted}</option>`
        selB.innerHTML += `<option value="${m}">${formatted}</option>`
    })
    if (prevA && months.includes(prevA)) selA.value = prevA
    if (prevB && months.includes(prevB)) selB.value = prevB
}

/**
 * 设置区域筛选
 */
export function setProductRegions(regions) {
    currentRegions = regions
}

/**
 * 设置品类过滤
 */
export function setProductCategoryFilter(filter) {
    currentCategoryFilter = filter
}

/**
 * 加载产品数据
 */
export function loadProductData() {
    productData = getProductList(currentRegions, currentCategoryFilter)
}

/**
 * 渲染产品分析视图
 */
export function renderProductView() {
    loadProductData()
    populateCompareSelects()
    renderProductTable()
}

/**
 * 渲染产品表格
 */
function renderProductTable() {
    const months = getMonths()
    const searchTerm = (document.getElementById('product-search').value || '').trim().toLowerCase()

    // 过滤
    let filtered = [...productData]
    if (searchTerm) {
        filtered = filtered.filter(p =>
            p.name.toLowerCase().includes(searchTerm) ||
            p.code.toLowerCase().includes(searchTerm)
        )
    }

    // 排序
    if (compareActive && currentSort.startsWith('diff_')) {
        const isDesc = currentSort === 'diff_desc'
        filtered.sort((a, b) => {
            const aA = a.data.find(d => d.month === compareMonthA)?.ssd2 || 0
            const aB = a.data.find(d => d.month === compareMonthB)?.ssd2 || 0
            const diffA = aB - aA

            const bA = b.data.find(d => d.month === compareMonthA)?.ssd2 || 0
            const bB = b.data.find(d => d.month === compareMonthB)?.ssd2 || 0
            const diffB = bB - bA

            return isDesc ? diffB - diffA : diffA - diffB
        })
    } else if (currentSort.startsWith('month_')) {
        const parts = currentSort.split('_')
        const sortMonth = parts[1]
        const isDesc = parts[2] === 'desc'
        filtered.sort((a, b) => {
            const valA = a.data.find(d => d.month === sortMonth)?.ssd2 || 0
            const valB = b.data.find(d => d.month === sortMonth)?.ssd2 || 0
            return isDesc ? valB - valA : valA - valB
        })
    } else {
        switch (currentSort) {
            case 'sales_desc':
                filtered.sort((a, b) => b.totalSales - a.totalSales)
                break
            case 'sales_asc':
                filtered.sort((a, b) => a.totalSales - b.totalSales)
                break
            case 'name_asc':
                filtered.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
                break
        }
    }

    // 限制显示数量（性能）
    const maxShow = 200
    const showData = filtered.slice(0, maxShow)

    document.getElementById('product-count').textContent =
        `共 ${filtered.length} 个产品${filtered.length > maxShow ? ` (显示前${maxShow}个)` : ''}`

    // 对比汇总
    renderCompareSummary(filtered)

    // 表头
    const thead = document.getElementById('product-thead')
    let thHtml = '<tr><th>产品</th><th>操作</th>'

    // 如果对比模式激活，在月份前增加三列：对比月A，对比月B，差值列
    if (compareActive && compareMonthA && compareMonthB) {
        thHtml += `<th class="compare-th compare-col-a" style="background:#f8fafc;border-right:1px dashed #e2e8f0">${formatMonth(compareMonthA)}<br><small style="color:#94a3b8;font-weight:normal">基准月</small></th>`
        thHtml += `<th class="compare-th compare-col-b" style="background:#f8fafc;border-right:1px dashed #e2e8f0">${formatMonth(compareMonthB)}<br><small style="color:#94a3b8;font-weight:normal">对比月</small></th>`

        const isDiffDesc = currentSort === 'diff_desc'
        const isDiffAsc = currentSort === 'diff_asc'
        const diffIcon = isDiffDesc ? ' ↓' : (isDiffAsc ? ' ↑' : ' ↕')
        const diffColor = (isDiffDesc || isDiffAsc) ? '#6C5CE7' : '#9CA3AF'

        thHtml += `<th class="compare-th compare-col-diff diff-sortable" style="background:#f1f5f9;border-right:2px solid #cbd5e1;cursor:pointer;" title="点击按差值排序">销售额差异<span style="font-size:10px;color:${diffColor};margin-left:4px;font-weight:bold">${diffIcon}</span></th>`
    }

    months.forEach(m => {
        const isCurrentSort = currentSort.startsWith('month_' + m)
        const isDesc = currentSort === 'month_' + m + '_desc'
        const isAsc = currentSort === 'month_' + m + '_asc'
        const icon = isDesc ? ' ↓' : (isAsc ? ' ↑' : ' ↕')
        const iconColor = isCurrentSort ? '#6C5CE7' : '#9CA3AF'
        thHtml += `<th class="sortable-month" data-month="${m}" style="cursor:pointer;" title="点击按此月销售额排序">${formatMonth(m)}<span style="font-size:10px;color:${iconColor};margin-left:4px;font-weight:bold">${icon}</span></th>`
    })
    thHtml += '</tr>'
    thead.innerHTML = thHtml

    // 绑定表头点击排序事件
    thead.querySelectorAll('.sortable-month').forEach(th => {
        th.addEventListener('click', () => {
            const m = th.dataset.month
            if (currentSort === 'month_' + m + '_desc') {
                currentSort = 'month_' + m + '_asc'
            } else {
                currentSort = 'month_' + m + '_desc'
            }

            // 更新下拉框UI以显示当前处于特定月份排序状态
            const select = document.getElementById('product-sort')
            let dynamicOpt = select.querySelector('.dynamic-sort')
            if (!dynamicOpt) {
                dynamicOpt = document.createElement('option')
                dynamicOpt.className = 'dynamic-sort'
                select.insertBefore(dynamicOpt, select.firstChild)
            }
            const isDesc = currentSort.includes('_desc')
            dynamicOpt.value = currentSort
            dynamicOpt.textContent = `按 ${formatMonth(m)} ${isDesc ? '降序' : '升序'}`
            select.value = currentSort

            renderProductTable()
        })
    })

    // 绑定差异列表头排序事件
    const diffTh = thead.querySelector('.diff-sortable')
    if (diffTh) {
        diffTh.addEventListener('click', () => {
            currentSort = currentSort === 'diff_desc' ? 'diff_asc' : 'diff_desc'

            const select = document.getElementById('product-sort')
            let dynamicOpt = select.querySelector('.dynamic-sort')
            if (!dynamicOpt) {
                dynamicOpt = document.createElement('option')
                dynamicOpt.className = 'dynamic-sort'
                select.insertBefore(dynamicOpt, select.firstChild)
            }
            dynamicOpt.value = currentSort
            dynamicOpt.textContent = `差值${currentSort === 'diff_desc' ? '降序' : '升序'} (${formatMonth(compareMonthB)} - ${formatMonth(compareMonthA)})`
            select.value = currentSort

            renderProductTable()
        })
    }

    // 表体
    const tbody = document.getElementById('product-tbody')
    tbody.innerHTML = ''

    showData.forEach(product => {
        const monthMap = new Map(product.data.map(d => [d.month, d]))

        const row = document.createElement('tr')
        let html = `<td><span class="row-name"><span title="${escapeHtml(product.code)}">${escapeHtml(product.name)}</span></span></td>`
        html += `<td style="text-align:center"><button class="product-chart-btn" data-code="${escapeHtml(product.code)}">📈 趋势图</button></td>`

        // 对比模式展示差异
        if (compareActive && compareMonthA && compareMonthB) {
            const dA = monthMap.get(compareMonthA)
            const dB = monthMap.get(compareMonthB)
            const valA = dA?.ssd2 || 0
            const valB = dB?.ssd2 || 0
            const diff = valB - valA
            const diffColor = diff > 0 ? '#b91c1c' : (diff < 0 ? '#15803d' : '#6B7280')
            const diffSign = diff > 0 ? '+' : ''
            let pctHtml = ''
            if (valA > 0) {
                const pct = (diff / valA) * 100
                pctHtml = `<span style="font-size:10px;margin-left:4px;color:${diffColor}">${diffSign}${pct.toFixed(1)}%</span>`
            }

            const subA = dA ? `<span class="cell-sub">${formatNum(dA.usd ?? 0, 1)} / ${formatNum(dA.unitPrice ?? 0, 1)}</span>` : ''
            const subB = dB ? `<span class="cell-sub">${formatNum(dB.usd ?? 0, 1)} / ${formatNum(dB.unitPrice ?? 0, 1)}</span>` : ''

            html += `<td class="compare-col-a" style="background:#f8fafc;border-right:1px dashed #e2e8f0;text-align:center">${dA ? `<span class="cell-value">${formatNum(valA, 2)}</span>${subA}` : '-'}</td>`
            html += `<td class="compare-col-b" style="background:#f8fafc;border-right:1px dashed #e2e8f0;text-align:center">${dB ? `<span class="cell-value">${formatNum(valB, 2)}</span>${subB}` : '-'}</td>`
            html += `<td class="compare-col-diff" style="background:#f1f5f9;border-right:2px solid #cbd5e1;text-align:center"><span style="font-weight:600;color:${diffColor}">${diffSign}${formatNum(diff, 2)}</span>${pctHtml}</td>`
        }

        months.forEach(m => {
            const d = monthMap.get(m)
            if (d) {
                const usdStr = d.usd != null ? formatNum(d.usd, 1) : '-'
                const priceStr = d.unitPrice != null ? formatNum(d.unitPrice, 1) : '-'
                html += `<td><span class="cell-value">${formatNum(d.ssd2, 2)}</span><span class="cell-sub">${usdStr} / ${priceStr}</span></td>`
            } else {
                html += '<td>-</td>'
            }
        })

        row.innerHTML = html
        tbody.appendChild(row)

        // 绑定趋势图按钮
        const btn = row.querySelector('.product-chart-btn')
        btn.addEventListener('click', () => {
            showProductModal(product)
        })
    })
}

/**
 * 显示产品趋势图弹窗
 */
function showProductModal(product) {
    const modal = document.getElementById('product-chart-modal')
    modal.classList.remove('hidden')
    document.getElementById('modal-title').textContent = `${product.name} (${product.code})`

    // 渲染图表
    setTimeout(() => {
        renderProductChart('product-trend-chart', product.name, product.data)
        renderSubChart('product-sub-chart', product.data)
    }, 100)
}

/**
 * 关闭弹窗
 */
function closeModal() {
    document.getElementById('product-chart-modal').classList.add('hidden')
}

/**
 * 渲染对比汇总卡片
 */
function renderCompareSummary(allProducts) {
    const el = document.getElementById('compare-summary')
    if (!compareActive || !compareMonthA || !compareMonthB) {
        el.classList.add('hidden')
        el.innerHTML = ''
        return
    }

    let totalA = 0, totalB = 0
    let upCount = 0, upSum = 0
    let downCount = 0, downSum = 0
    let noDataCount = 0

    allProducts.forEach(p => {
        const dA = p.data.find(d => d.month === compareMonthA)
        const dB = p.data.find(d => d.month === compareMonthB)
        const valA = dA?.ssd2 || 0
        const valB = dB?.ssd2 || 0
        if (!dA && !dB) { noDataCount++; return }
        totalA += valA
        totalB += valB
        const diff = valB - valA
        if (diff > 0) { upCount++; upSum += diff }
        else if (diff < 0) { downCount++; downSum += diff }
    })

    const totalDiff = totalB - totalA
    const totalDiffColor = totalDiff >= 0 ? '#b91c1c' : '#15803d'
    const totalSign = totalDiff >= 0 ? '+' : ''

    const fmtK = (v) => {
        const abs = Math.abs(v)
        const sign = v < 0 ? '-' : (v > 0 ? '+' : '')
        if (abs >= 10000) return sign + (abs / 10000).toFixed(1) + 'w'
        if (abs >= 1000) return sign + (abs / 1000).toFixed(1) + 'k'
        return sign + abs.toFixed(1)
    }

    el.classList.remove('hidden')
    el.innerHTML = `
        <div class="compare-summary-inner">
            <div class="compare-summary-title">
                <span class="compare-title-text">📊 对比汇总</span>
                <span class="compare-months-label">${formatMonth(compareMonthA)} → ${formatMonth(compareMonthB)}</span>
            </div>
            <div class="compare-summary-cards">
                <div class="csum-card csum-total">
                    <div class="csum-label">总销售额变化</div>
                    <div class="csum-value" style="color:${totalDiffColor}">${totalSign}${fmtK(totalDiff)}</div>
                    <div class="csum-sub">${formatMonth(compareMonthA)}: ${fmtK(totalA)} → ${formatMonth(compareMonthB)}: ${fmtK(totalB)}</div>
                </div>
                <div class="csum-card csum-up">
                    <div class="csum-label">📈 增加的产品</div>
                    <div class="csum-value" style="color:#b91c1c">${upCount} 个</div>
                    <div class="csum-sub">共增加 <strong style="color:#b91c1c">+${fmtK(upSum)}</strong></div>
                </div>
                <div class="csum-card csum-down">
                    <div class="csum-label">📉 减少的产品</div>
                    <div class="csum-value" style="color:#15803d">${downCount} 个</div>
                    <div class="csum-sub">共减少 <strong style="color:#15803d">${fmtK(downSum)}</strong></div>
                </div>
                <div class="csum-card csum-flat">
                    <div class="csum-label">— 无变化/无数据</div>
                    <div class="csum-value" style="color:#94a3b8">${allProducts.length - upCount - downCount - noDataCount} 个</div>
                    <div class="csum-sub">无数据: ${noDataCount} 个</div>
                </div>
            </div>
        </div>
    `
}

function escapeHtml(str) {
    const div = document.createElement('div')
    div.textContent = str
    return div.innerHTML
}
