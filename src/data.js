import Papa from 'papaparse'
import * as XLSX from 'xlsx'

// 品类层级字段映射
export const LEVEL_FIELDS = ['Division', 'Commodity Category', 'Commodity Group', 'Sub Commodity Group']
export const LEVEL_NAMES = ['Division', '品类', '中类', '小类']

// 数据存储
let rawData = []
let aggregatedCache = new Map()

/**
 * 处理解析后的 JSON 数据
 */
function processParsedData(data, onProgress, resolve) {
    if (onProgress) onProgress('数据采集完成，正在清洗...')

    // 过滤掉无效行
    rawData = data.filter(row => row.region && row.Month)

    // 清洗：去除字段名行（如果有）
    rawData = rawData.filter(row => row.region !== 'region')

    // 清理空白字符
    rawData.forEach(row => {
        if (row.Item_Code) row.Item_Code = String(row.Item_Code).trim()
        if (row.Item_Name) row.Item_Name = String(row.Item_Name).trim()
    })

    if (onProgress) onProgress(`共加载 ${rawData.length} 条记录`)
    aggregatedCache.clear()
    resolve(rawData)
}

/**
 * 加载并解析数据（支持 CSV 或 Excel 文件对象）
 */
export function loadCSV(source, onProgress) {
    return new Promise((resolve, reject) => {
        // 如果是文件对象，检查扩展名
        if (source instanceof File) {
            const fileName = source.name.toLowerCase()

            // Excel 处理
            if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
                const reader = new FileReader()
                reader.onload = (e) => {
                    try {
                        if (onProgress) onProgress('正在读取 Excel 内容...')
                        const data = new Uint8Array(e.target.result)
                        const workbook = XLSX.read(data, { type: 'array' })

                        // 默认取第一个工作表
                        const firstSheetName = workbook.SheetNames[0]
                        const worksheet = workbook.Sheets[firstSheetName]

                        // 转换为 JSON
                        const json = XLSX.utils.sheet_to_json(worksheet)
                        processParsedData(json, onProgress, resolve)
                    } catch (err) {
                        reject(err)
                    }
                }
                reader.onerror = (err) => reject(err)
                reader.readAsArrayBuffer(source)
                return
            }
        }

        // CSV 或 URL 处理（原有逻辑）
        Papa.parse(source, {
            download: typeof source === 'string',
            header: true,
            skipEmptyLines: true,
            dynamicTyping: false,
            complete: (results) => {
                processParsedData(results.data, onProgress, resolve)
            },
            error: (err) => reject(err)
        })
    })
}

/**
 * 获取所有区域
 */
export function getRegions() {
    const set = new Set(rawData.map(r => r.region))
    return [...set].sort()
}

/**
 * 获取所有月份（排序）
 */
export function getMonths() {
    const set = new Set(rawData.map(r => r.Month))
    return [...set].sort()
}

/**
 * 获取指定层级的唯一值（可按上层过滤）
 */
export function getLevelValues(level, filters = {}) {
    let data = rawData
    for (let i = 0; i < level; i++) {
        const field = LEVEL_FIELDS[i]
        const filterVal = filters[field]
        if (filterVal) {
            if (Array.isArray(filterVal)) {
                if (filterVal.length > 0 && !filterVal.includes('ALL')) {
                    data = data.filter(r => filterVal.includes(r[field]))
                }
            } else if (filterVal !== 'ALL') {
                data = data.filter(r => r[field] === filterVal)
            }
        }
    }
    const field = LEVEL_FIELDS[level]
    const set = new Set(data.map(r => r[field]).filter(Boolean))
    return [...set].sort()
}

/**
 * 按条件过滤原始数据
 */
function filterData(regions, categoryFilters) {
    let data = rawData

    // 区域过滤
    if (regions && regions.length > 0 && !regions.includes('ALL')) {
        data = data.filter(r => regions.includes(r.region))
    }

    // 品类层级过滤
    if (categoryFilters) {
        for (const [field, value] of Object.entries(categoryFilters)) {
            if (value) {
                if (Array.isArray(value)) {
                    if (value.length > 0 && !value.includes('ALL')) {
                        data = data.filter(r => value.includes(r[field]))
                    }
                } else if (value !== 'ALL') {
                    data = data.filter(r => r[field] === value)
                }
            }
        }
    }

    return data
}

/**
 * 聚合数据：按月份汇总指标
 * @returns Array<{month, ssd2, salesAmount, salesQty, unitPrice, dailyQty}>
 */
export function aggregateByMonth(regions, categoryPath) {
    const filtered = filterData(regions, categoryPath)
    const monthMap = new Map()

    for (const row of filtered) {
        const month = row.Month
        if (!monthMap.has(month)) {
            monthMap.set(month, { ssd2: 0, salesAmount: 0, salesQty: 0 })
        }
        const m = monthMap.get(month)
        m.ssd2 += parseFloat(row.SSD2) || 0
        m.salesAmount += parseFloat(row['Sales Amount']) || 0
        m.salesQty += parseFloat(row.Sales_Qty) || 0
    }

    const result = []
    for (const [month, m] of monthMap) {
        const unitPrice = m.salesQty !== 0 ? m.salesAmount / m.salesQty : 0
        const dailyQty = unitPrice !== 0 ? m.ssd2 / unitPrice : 0
        result.push({
            month,
            ssd2: m.ssd2,
            salesAmount: m.salesAmount,
            salesQty: m.salesQty,
            unitPrice,
            dailyQty
        })
    }

    return result.sort((a, b) => a.month.localeCompare(b.month))
}

/**
 * 聚合数据：按子品类×月份汇总
 * @param level 当前展开的层级（0-3），返回 level+1 层级的子项
 * @returns Map<childName, Array<{month, ssd2, salesAmount, salesQty, unitPrice, dailyQty}>>
 */
export function aggregateByChild(regions, categoryPath, level) {
    if (level >= LEVEL_FIELDS.length) return new Map()

    const childField = LEVEL_FIELDS[level]
    const filtered = filterData(regions, categoryPath)

    // 按子品类×月份聚合
    const childMonthMap = new Map()

    for (const row of filtered) {
        const childName = row[childField] || '(未分类)'
        const month = row.Month

        if (!childMonthMap.has(childName)) {
            childMonthMap.set(childName, new Map())
        }
        const monthMap = childMonthMap.get(childName)
        if (!monthMap.has(month)) {
            monthMap.set(month, { ssd2: 0, salesAmount: 0, salesQty: 0 })
        }
        const m = monthMap.get(month)
        m.ssd2 += parseFloat(row.SSD2) || 0
        m.salesAmount += parseFloat(row['Sales Amount']) || 0
        m.salesQty += parseFloat(row.Sales_Qty) || 0
    }

    // 转换结果
    const result = new Map()
    for (const [childName, monthMap] of childMonthMap) {
        const arr = []
        for (const [month, m] of monthMap) {
            const unitPrice = m.salesQty !== 0 ? m.salesAmount / m.salesQty : 0
            const dailyQty = unitPrice !== 0 ? m.ssd2 / unitPrice : 0
            arr.push({ month, ssd2: m.ssd2, salesAmount: m.salesAmount, salesQty: m.salesQty, unitPrice, dailyQty })
        }
        arr.sort((a, b) => a.month.localeCompare(b.month))
        result.set(childName, arr)
    }

    return result
}

/**
 * 获取产品列表（按品类过滤）
 * @returns Array<{code, name, data: Array<{month, ssd2, unitPrice, dailyQty}>}>
 */
export function getProductList(regions, categoryPath) {
    const filtered = filterData(regions, categoryPath)

    // 按产品×月份聚合
    const productMap = new Map()

    for (const row of filtered) {
        const code = row.Item_Code
        const name = row.Item_Name
        const key = code
        const month = row.Month

        if (!productMap.has(key)) {
            productMap.set(key, { code, name, months: new Map() })
        }
        const prod = productMap.get(key)
        if (!prod.months.has(month)) {
            prod.months.set(month, { ssd2: 0, usd: 0, salesAmount: 0, salesQty: 0 })
        }
        const m = prod.months.get(month)
        m.ssd2 += parseFloat(row.SSD2) || 0
        m.usd += parseFloat(row.USD) || 0
        m.salesAmount += parseFloat(row['Sales Amount']) || 0
        m.salesQty += parseFloat(row.Sales_Qty) || 0
    }

    // 转换
    const result = []
    for (const [key, prod] of productMap) {
        const data = []
        let totalSales = 0
        for (const [month, m] of prod.months) {
            const unitPrice = m.salesQty !== 0 ? m.salesAmount / m.salesQty : 0
            const dailyQty = unitPrice !== 0 ? m.ssd2 / unitPrice : 0
            data.push({ month, ssd2: m.ssd2, usd: m.usd, salesAmount: m.salesAmount, salesQty: m.salesQty, unitPrice, dailyQty })
            totalSales += m.salesAmount
        }
        data.sort((a, b) => a.month.localeCompare(b.month))
        result.push({ code: prod.code, name: prod.name, data, totalSales })
    }

    return result
}

/**
 * 获取过滤后记录数
 */
export function getFilteredCount(regions, categoryPath) {
    return filterData(regions, categoryPath).length
}

export function getRawData() {
    return rawData
}
