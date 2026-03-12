/**
 * chart.js — ECharts 图表封装
 */
import * as echarts from 'echarts'

// 图表实例缓存
const chartInstances = new Map()
// ResizeObserver缓存
const resizeObservers = new Map()

// 多品类配色板
const MULTI_COLORS = [
    '#6C5CE7', '#00B894', '#E17055', '#0984E3', '#FDCB6E',
    '#E84393', '#00CEC9', '#D63031', '#6C5B7B', '#F8B500',
    '#2D3436', '#55A3F0', '#FF7675', '#74B9FF', '#A29BFE'
]

/**
 * 格式化数字
 */
function formatNum(val, decimals = 1) {
    if (val === undefined || val === null || isNaN(val)) return '-'
    if (Math.abs(val) >= 10000) {
        return (val / 10000).toFixed(decimals) + 'w'
    }
    if (Math.abs(val) >= 1000) {
        return (val / 1000).toFixed(decimals) + 'k'
    }
    return val.toFixed(decimals)
}

/**
 * 格式化月份显示
 */
function formatMonth(m) {
    if (!m || m.length < 6) return m
    return m.substring(0, 4) + '-' + m.substring(m.length - 2)
}

/**
 * 获取基于季度的图表背景色块 (markArea)，用于区分不同的季度，方便对比
 */
function getQuarterMarkArea(months) {
    if (!months || months.length === 0) return undefined

    const data = []
    let currentQuarter = null
    let startMonth = null
    let endMonth = null

    for (let i = 0; i < months.length; i++) {
        const m = months[i]
        const year = m.substring(0, 4)
        const moStr = m.includes('-') || m.includes('/') ? m.substring(5, 7) : m.substring(4, 6)
        const mo = parseInt(moStr, 10)
        const qNum = Math.ceil(mo / 3)
        const quarter = `${year}-Q${qNum}`

        if (quarter !== currentQuarter) {
            if (currentQuarter !== null && startMonth !== null) {
                const prevQNum = parseInt(currentQuarter.split('-Q')[1], 10)
                if (prevQNum % 2 === 0) { // 偶数季度添加背景阴影以交替区分
                    data.push([{ xAxis: startMonth }, { xAxis: endMonth }])
                }
            }
            currentQuarter = quarter
            startMonth = m
        }
        endMonth = m
    }

    // 处理最后一个季度
    if (currentQuarter !== null && startMonth !== null) {
        const qNum = parseInt(currentQuarter.split('-Q')[1], 10)
        if (qNum % 2 === 0) {
            data.push([{ xAxis: startMonth }, { xAxis: endMonth }])
        }
    }

    if (data.length === 0) return undefined

    return {
        silent: true,
        itemStyle: {
            color: 'rgba(108, 92, 231, 0.04)' // 极浅的紫色半透明色块
        },
        data: data
    }
}

/**
 * 获取或创建图表实例
 */
function getChart(containerId) {
    const dom = document.getElementById(containerId)
    if (!dom) return null

    let chart = chartInstances.get(containerId)
    if (chart) {
        chart.dispose()
    }
    // 清除旧observer
    if (resizeObservers.has(containerId)) {
        resizeObservers.get(containerId).disconnect()
    }

    chart = echarts.init(dom)
    chartInstances.set(containerId, chart)

    const ro = new ResizeObserver(() => chart.resize())
    ro.observe(dom)
    resizeObservers.set(containerId, ro)

    return chart
}

/**
 * 渲染主趋势图（单品类：SSD2 + 店日均件数）
 */
export function renderMainChart(containerId, data) {
    const chart = getChart(containerId)
    if (!chart) return

    const months = data.map(d => formatMonth(d.month))
    const ssd2Values = data.map(d => d.ssd2)
    const dailyQtyValues = data.map(d => d.dailyQty)

    const option = {
        tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(255,255,255,0.96)',
            borderColor: '#E8E5F0',
            borderWidth: 1,
            textStyle: { color: '#1A1A2E', fontSize: 12, fontFamily: 'DM Sans, Noto Sans SC' },
            formatter: (params) => {
                let html = `<div style="font-weight:600;margin-bottom:6px">${params[0].axisValue}</div>`
                params.forEach(p => {
                    const color = p.color
                    const marker = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};margin-right:6px"></span>`

                    // 追加 YoY tooltip 支持
                    let yoyStr = ''
                    const currentMonthStr = p.name
                    if (currentMonthStr) {
                        const [year, mo] = currentMonthStr.split('-')
                        const lastYearStr = `${parseInt(year, 10) - 1}-${mo}`
                        const lastYearIdx = months.indexOf(lastYearStr)
                        if (lastYearIdx !== -1) {
                            const lastValues = p.seriesName.includes('SSD2') ? ssd2Values : dailyQtyValues
                            const lastVal = lastValues[lastYearIdx]
                            if (lastVal > 0) {
                                const pct = ((p.value - lastVal) / lastVal) * 100
                                const isUp = pct > 0
                                const yoyColor = isUp ? '#b91c1c' : '#15803d'
                                const sign = isUp ? '↑' : '↓'
                                yoyStr = `<span style="color:${yoyColor}; font-weight:600; font-size:11px; margin-left:8px;">${sign}${Math.abs(pct).toFixed(1)}%</span>`
                            }
                        }
                    }

                    html += `<div style="margin:3px 0">${marker}${p.seriesName}: <strong>${formatNum(p.value, 2)}</strong>${yoyStr}</div>`
                })
                return html
            }
        },
        legend: {
            data: ['店日均销售额 (SSD2)', '店日均件数'],
            top: 0,
            right: 0,
            textStyle: { fontSize: 11, color: '#6B7280' },
            itemWidth: 16,
            itemHeight: 8,
            itemGap: 20
        },
        grid: {
            top: 40,
            left: 60,
            right: 60,
            bottom: 30
        },
        xAxis: {
            type: 'category',
            data: months,
            axisLine: { lineStyle: { color: '#E8E5F0' } },
            axisTick: { show: false },
            axisLabel: { color: '#6B7280', fontSize: 11 }
        },
        yAxis: [
            {
                type: 'value',
                name: '店日均销售额',
                nameTextStyle: { color: '#9CA3AF', fontSize: 10 },
                axisLine: { show: false },
                axisTick: { show: false },
                splitLine: { lineStyle: { color: '#F0EDF5', type: 'dashed' } },
                axisLabel: { color: '#9CA3AF', fontSize: 11, formatter: v => formatNum(v) }
            },
            {
                type: 'value',
                name: '店日均件数',
                nameTextStyle: { color: '#9CA3AF', fontSize: 10 },
                axisLine: { show: false },
                axisTick: { show: false },
                splitLine: { show: false },
                axisLabel: { color: '#9CA3AF', fontSize: 11, formatter: v => formatNum(v) }
            }
        ],
        series: [
            {
                name: '店日均销售额 (SSD2)',
                type: 'line',
                data: ssd2Values,
                smooth: true,
                symbol: 'circle',
                symbolSize: 6,
                lineStyle: { width: 2.5, color: '#6C5CE7' },
                itemStyle: { color: '#6C5CE7' },
                areaStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                        { offset: 0, color: 'rgba(108,92,231,0.15)' },
                        { offset: 1, color: 'rgba(108,92,231,0.01)' }
                    ])
                },
                label: {
                    show: true,
                    position: 'top',
                    // formatter 里计算 YoY 同比
                    formatter: function (params) {
                        const val = formatNum(params.value, 1)
                        let yoyStr = ''
                        // 获取当前月份（例如 2024-05）
                        const currentMonthStr = params.name
                        if (currentMonthStr) {
                            const [year, mo] = currentMonthStr.split('-')
                            const lastYearStr = `${parseInt(year, 10) - 1}-${mo}`
                            // 查找上一年的索引
                            const lastYearIdx = months.indexOf(lastYearStr)
                            if (lastYearIdx !== -1) {
                                const lastVal = ssd2Values[lastYearIdx]
                                if (lastVal > 0) {
                                    const pct = ((params.value - lastVal) / lastVal) * 100
                                    yoyStr = pct > 0
                                        ? `{up|↑${Math.abs(pct).toFixed(1)}%}`
                                        : `{down|↓${Math.abs(pct).toFixed(1)}%}`
                                }
                            }
                        }
                        return yoyStr ? `${val}\n${yoyStr}` : val
                    },
                    rich: {
                        up: { color: '#b91c1c', fontSize: 9, fontWeight: 700, padding: [2, 0, 0, 0] },
                        down: { color: '#15803d', fontSize: 9, fontWeight: 700, padding: [2, 0, 0, 0] }
                    },
                    fontSize: 10,
                    color: '#6C5CE7',
                    fontWeight: 600
                },
                markArea: getQuarterMarkArea(months)
            },
            {
                name: '店日均件数',
                type: 'line',
                yAxisIndex: 1,
                data: dailyQtyValues,
                smooth: true,
                symbol: 'circle',
                symbolSize: 5,
                lineStyle: { width: 2, color: '#00B894' },
                itemStyle: { color: '#00B894' },
                label: {
                    show: false
                }
            }
        ]
    }

    chart.setOption(option)
}

/**
 * 渲染次要趋势图（单品类：件单价）
 */
export function renderSubChart(containerId, data) {
    const chart = getChart(containerId)
    if (!chart) return

    const months = data.map(d => formatMonth(d.month))
    const unitPriceValues = data.map(d => d.unitPrice)

    const option = {
        tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(255,255,255,0.96)',
            borderColor: '#E8E5F0',
            borderWidth: 1,
            textStyle: { color: '#1A1A2E', fontSize: 12, fontFamily: 'DM Sans, Noto Sans SC' },
            formatter: (params) => {
                const p = params[0]
                let yoyStr = ''
                const currentMonthStr = p.name
                if (currentMonthStr) {
                    const [year, mo] = currentMonthStr.split('-')
                    const lastYearStr = `${parseInt(year, 10) - 1}-${mo}`
                    const lastYearIdx = months.indexOf(lastYearStr)
                    if (lastYearIdx !== -1) {
                        const lastVal = unitPriceValues[lastYearIdx]
                        if (lastVal > 0) {
                            const pct = ((p.value - lastVal) / lastVal) * 100
                            const isUp = pct > 0
                            const yoyColor = isUp ? '#b91c1c' : '#15803d'
                            const sign = isUp ? '↑' : '↓'
                            yoyStr = `<span style="color:${yoyColor}; font-weight:600; font-size:11px; margin-left:8px;">${sign}${Math.abs(pct).toFixed(1)}%</span>`
                        }
                    }
                }
                const marker = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};margin-right:6px"></span>`
                return `<div style="font-weight:600;margin-bottom:6px">${p.axisValue}</div><div>${marker}件单价: <strong>${formatNum(p.value, 2)}</strong>${yoyStr}</div>`
            }
        },
        grid: {
            top: 20,
            left: 60,
            right: 60,
            bottom: 25
        },
        xAxis: {
            type: 'category',
            data: months,
            axisLine: { lineStyle: { color: '#E8E5F0' } },
            axisTick: { show: false },
            axisLabel: { color: '#9CA3AF', fontSize: 10 }
        },
        yAxis: {
            type: 'value',
            scale: true,
            name: '件单价',
            nameTextStyle: { color: '#9CA3AF', fontSize: 10 },
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: '#F0EDF5', type: 'dashed' } },
            axisLabel: { color: '#9CA3AF', fontSize: 10, formatter: v => formatNum(v) }
        },
        series: [
            {
                name: '件单价',
                type: 'line',
                data: unitPriceValues,
                smooth: true,
                symbol: 'circle',
                symbolSize: 5,
                lineStyle: { width: 2, color: '#FDCB6E' },
                itemStyle: { color: '#FDCB6E' },
                areaStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                        { offset: 0, color: 'rgba(253,203,110,0.12)' },
                        { offset: 1, color: 'rgba(253,203,110,0.01)' }
                    ])
                },
                label: {
                    show: true,
                    position: 'top',
                    formatter: function (params) {
                        const val = formatNum(params.value, 1)
                        let yoyStr = ''
                        const currentMonthStr = params.name
                        if (currentMonthStr) {
                            const [year, mo] = currentMonthStr.split('-')
                            const lastYearStr = `${parseInt(year, 10) - 1}-${mo}`
                            const lastYearIdx = months.indexOf(lastYearStr)
                            if (lastYearIdx !== -1) {
                                const lastVal = unitPriceValues[lastYearIdx]
                                if (lastVal > 0) {
                                    const pct = ((params.value - lastVal) / lastVal) * 100
                                    yoyStr = pct > 0
                                        ? `{up|↑${Math.abs(pct).toFixed(1)}%}`
                                        : `{down|↓${Math.abs(pct).toFixed(1)}%}`
                                }
                            }
                        }
                        return yoyStr ? `${val}\n${yoyStr}` : val
                    },
                    rich: {
                        up: { color: '#b91c1c', fontSize: 9, fontWeight: 700, padding: [2, 0, 0, 0] },
                        down: { color: '#15803d', fontSize: 9, fontWeight: 700, padding: [2, 0, 0, 0] }
                    },
                    fontSize: 10,
                    color: '#E17055',
                    fontWeight: 500
                },
                markArea: getQuarterMarkArea(months)
            }
        ]
    }

    chart.setOption(option)
}

/**
 * 渲染多品类主趋势图
 * @param containerId DOM容器ID
 * @param multiData Map<名称, Array<{month, ssd2, unitPrice, dailyQty}>>
 * @param metric 当前指标 'ssd2' | 'unit_price' | 'daily_qty'
 * @param months 全部月份列表
 */
export function renderMultiLineChart(containerId, multiData, metric, months) {
    const chart = getChart(containerId)
    if (!chart) return

    const formattedMonths = months.map(m => formatMonth(m))
    const metricLabel = metric === 'ssd2' ? '店日均销售额' : metric === 'unit_price' ? '件单价' : '店日均件数'

    const series = []
    const legendData = []
    let idx = 0

    for (const [name, info] of multiData) {
        const data = info.data || info
        const color = info.color || MULTI_COLORS[idx % MULTI_COLORS.length]
        const monthMap = new Map(data.map(d => [d.month, d]))

        const values = months.map(m => {
            const d = monthMap.get(m)
            if (!d) return null
            if (metric === 'ssd2') return d.ssd2
            if (metric === 'unit_price') return d.unitPrice
            return d.dailyQty
        })

        legendData.push(name)
        series.push({
            name: name,
            type: 'line',
            data: values,
            smooth: true,
            symbol: 'circle',
            symbolSize: 5,
            connectNulls: true,
            lineStyle: { width: 2.5, color },
            itemStyle: { color },
            label: {
                show: multiData.size <= 3,
                position: 'top',
                formatter: p => p.value != null ? formatNum(p.value) : '',
                fontSize: 10,
                color,
                fontWeight: 600
            },
            markArea: idx === 0 ? getQuarterMarkArea(formattedMonths) : undefined
        })
        idx++
    }

    const option = {
        tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(255,255,255,0.96)',
            borderColor: '#E8E5F0',
            borderWidth: 1,
            textStyle: { color: '#1A1A2E', fontSize: 12, fontFamily: 'DM Sans, Noto Sans SC' },
            formatter: (params) => {
                let html = `<div style="font-weight:600;margin-bottom:6px">${params[0].axisValue}</div>`
                params.forEach(p => {
                    if (p.value == null) return
                    const marker = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};margin-right:6px"></span>`
                    html += `<div style="margin:3px 0">${marker}${p.seriesName}: <strong>${formatNum(p.value, 2)}</strong></div>`
                })
                return html
            }
        },
        legend: {
            data: legendData,
            top: 0,
            right: 0,
            textStyle: { fontSize: 11, color: '#6B7280' },
            itemWidth: 16,
            itemHeight: 8,
            itemGap: 16,
            type: legendData.length > 8 ? 'scroll' : 'plain'
        },
        grid: {
            top: legendData.length > 8 ? 50 : 40,
            left: 60,
            right: 20,
            bottom: 30
        },
        xAxis: {
            type: 'category',
            data: formattedMonths,
            axisLine: { lineStyle: { color: '#E8E5F0' } },
            axisTick: { show: false },
            axisLabel: { color: '#6B7280', fontSize: 11 }
        },
        yAxis: {
            type: 'value',
            name: metricLabel,
            nameTextStyle: { color: '#9CA3AF', fontSize: 10 },
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: '#F0EDF5', type: 'dashed' } },
            axisLabel: { color: '#9CA3AF', fontSize: 11, formatter: v => formatNum(v) }
        },
        series
    }

    chart.setOption(option)
}

/**
 * 渲染多品类件单价子图
 */
export function renderMultiSubChart(containerId, multiData, metric, months) {
    const chart = getChart(containerId)
    if (!chart) return

    const formattedMonths = months.map(m => formatMonth(m))
    // 子图显示的是和主图不同的指标
    const subMetric = metric === 'unit_price' ? 'ssd2' : 'unit_price'
    const subLabel = subMetric === 'ssd2' ? '店日均销售额' : '件单价'

    const series = []
    let idx = 0

    for (const [name, info] of multiData) {
        const data = info.data || info
        const color = info.color || MULTI_COLORS[idx % MULTI_COLORS.length]
        const monthMap = new Map(data.map(d => [d.month, d]))

        const values = months.map(m => {
            const d = monthMap.get(m)
            if (!d) return null
            return subMetric === 'ssd2' ? d.ssd2 : d.unitPrice
        })

        series.push({
            name: name,
            type: 'line',
            data: values,
            smooth: true,
            symbol: 'circle',
            symbolSize: 4,
            connectNulls: true,
            lineStyle: { width: 2, color },
            itemStyle: { color },
            markArea: idx === 0 ? getQuarterMarkArea(formattedMonths) : undefined,
            label: {
                show: multiData.size <= 3,
                position: 'top',
                formatter: p => p.value != null ? formatNum(p.value, 2) : '',
                fontSize: 9,
                color,
                fontWeight: 500
            }
        })
        idx++
    }

    const option = {
        tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(255,255,255,0.96)',
            borderColor: '#E8E5F0',
            borderWidth: 1,
            textStyle: { color: '#1A1A2E', fontSize: 12, fontFamily: 'DM Sans, Noto Sans SC' },
            formatter: (params) => {
                let html = `<div style="font-weight:600;margin-bottom:4px">${params[0].axisValue}</div>`
                params.forEach(p => {
                    if (p.value == null) return
                    const marker = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};margin-right:6px"></span>`
                    html += `<div style="margin:2px 0">${marker}${p.seriesName}: <strong>${formatNum(p.value, 2)}</strong></div>`
                })
                return html
            }
        },
        grid: {
            top: 20,
            left: 60,
            right: 20,
            bottom: 25
        },
        xAxis: {
            type: 'category',
            data: formattedMonths,
            axisLine: { lineStyle: { color: '#E8E5F0' } },
            axisTick: { show: false },
            axisLabel: { color: '#9CA3AF', fontSize: 10 }
        },
        yAxis: {
            type: 'value',
            scale: true,
            name: subLabel,
            nameTextStyle: { color: '#9CA3AF', fontSize: 10 },
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: '#F0EDF5', type: 'dashed' } },
            axisLabel: { color: '#9CA3AF', fontSize: 10, formatter: v => formatNum(v) }
        },
        series
    }

    chart.setOption(option)
}

/**
 * 渲染产品趋势图（弹窗用，三指标）
 */
export function renderProductChart(containerId, productName, data) {
    const chart = getChart(containerId)
    if (!chart) return

    const months = data.map(d => formatMonth(d.month))

    const option = {
        title: {
            text: productName,
            left: 'center',
            textStyle: { fontSize: 14, fontWeight: 600, color: '#1A1A2E' }
        },
        tooltip: {
            trigger: 'axis',
            backgroundColor: 'rgba(255,255,255,0.96)',
            borderColor: '#E8E5F0',
            borderWidth: 1,
            textStyle: { color: '#1A1A2E', fontSize: 12 },
            formatter: (params) => {
                let html = `<div style="font-weight:600;margin-bottom:4px">${params[0].axisValue}</div>`
                params.forEach(p => {
                    const marker = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};margin-right:6px"></span>`
                    html += `<div style="margin:2px 0">${marker}${p.seriesName}: <strong>${formatNum(p.value, 2)}</strong></div>`
                })
                return html
            }
        },
        legend: {
            data: ['店日均销售额', '店日均件数'],
            top: 30,
            textStyle: { fontSize: 11, color: '#6B7280' }
        },
        grid: {
            top: 70,
            left: 60,
            right: 60,
            bottom: 30
        },
        xAxis: {
            type: 'category',
            data: months,
            axisLine: { lineStyle: { color: '#E8E5F0' } },
            axisTick: { show: false },
            axisLabel: { color: '#6B7280', fontSize: 11 }
        },
        yAxis: [
            {
                type: 'value',
                name: '金额',
                axisLine: { show: false },
                axisTick: { show: false },
                splitLine: { lineStyle: { color: '#F0EDF5', type: 'dashed' } },
                axisLabel: { color: '#9CA3AF', fontSize: 11, formatter: v => formatNum(v) }
            },
            {
                type: 'value',
                name: '件数',
                axisLine: { show: false },
                axisTick: { show: false },
                splitLine: { show: false },
                axisLabel: { color: '#9CA3AF', fontSize: 11, formatter: v => formatNum(v) }
            }
        ],
        series: [
            {
                name: '店日均销售额',
                type: 'bar',
                data: data.map(d => d.ssd2),
                barWidth: '35%',
                itemStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                        { offset: 0, color: '#6C5CE7' },
                        { offset: 1, color: '#A29BFE' }
                    ]),
                    borderRadius: [3, 3, 0, 0]
                },
                markArea: getQuarterMarkArea(months)
            },
            {
                name: '店日均件数',
                type: 'line',
                yAxisIndex: 1,
                data: data.map(d => d.dailyQty),
                smooth: true,
                symbol: 'diamond',
                symbolSize: 6,
                lineStyle: { width: 2, color: '#00B894' },
                itemStyle: { color: '#00B894' }
            }
        ]
    }

    chart.setOption(option)
}

/**
 * 获取多品类配色
 */
export function getMultiColor(index) {
    return MULTI_COLORS[index % MULTI_COLORS.length]
}

/**
 * 格式化数字（供表格使用）
 */
export { formatNum, formatMonth }
