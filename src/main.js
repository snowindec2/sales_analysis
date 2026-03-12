import './style.css'
import { loadCSV, getRegions, getMonths, getLevelValues, getFilteredCount, LEVEL_FIELDS } from './data.js'
import { initCategoryModule, setCategoryRegions, setCategoryPath, renderCategoryView } from './category.js'
import { initProductModule, setProductRegions, setProductCategoryFilter, renderProductView } from './product.js'

// 存储各级筛选器的选值
let filters = {
    regions: ['ALL'],
    division: ['ALL'],
    category: ['ALL'],
    group: ['ALL'],
    subgroup: ['ALL']
}

// 缓存动态创建的多选组件实例数据
const multiSelects = {
    regions: null,
    division: null,
    category: null,
    group: null,
    subgroup: null
}

/**
 * 应用启动环境
 */
async function init() {
    // 监听引导页按钮
    const btnStart = document.getElementById('btn-start-upload')
    const fileInput = document.getElementById('file-input')
    const dropZone = document.getElementById('drop-zone')

    if (btnStart) {
        btnStart.onclick = () => fileInput.click()
    }

    if (fileInput) {
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0]
            handleFileSelect(file)
        })
    }

    // 拖拽上传支持
    if (dropZone) {
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            dropZone.addEventListener(eventName, (e) => {
                e.preventDefault()
                e.stopPropagation()
            }, false)
        })

        const activeDrag = () => dropZone.classList.add('drag-over')
        const inactiveDrag = () => dropZone.classList.remove('drag-over')

        dropZone.addEventListener('dragenter', activeDrag, false)
        dropZone.addEventListener('dragover', activeDrag, false)
        dropZone.addEventListener('dragleave', inactiveDrag, false)
        dropZone.addEventListener('drop', (e) => {
            inactiveDrag()
            const file = e.dataTransfer.files[0]
            handleFileSelect(file)
        }, false)
    }
}

/**
 * 统一处理选中的文件
 */
async function handleFileSelect(file) {
    if (!file) return

    try {
        // 显示解析状态，并平滑退出引导内容
        const guide = document.getElementById('upload-guide')
        guide.style.transition = 'all 0.4s ease'
        guide.style.opacity = '0'
        guide.style.transform = 'translateY(-20px)'

        setTimeout(() => {
            guide.classList.add('hidden')
            const status = document.getElementById('processing-status')
            status.classList.remove('hidden')
            status.style.opacity = '0'
            status.style.transform = 'translateY(20px)'

            // 强制重绘
            status.offsetHeight
            status.style.transition = 'all 0.5s ease'
            status.style.opacity = '1'
            status.style.transform = 'translateY(0)'
        }, 400)

        const progressEl = document.getElementById('loading-progress')

        // 解析上传的文件
        await loadCSV(file, (msg) => {
            if (progressEl) progressEl.textContent = msg
        })

        // 初始化或重置多选组件
        initAllMultiSelects()

        // 初始化业务模块
        initCategoryModule()
        initProductModule()

        // 切换到分析模式（浅色主题）
        document.body.classList.add('analysis-mode')

        // 完成状态显示
        progressEl.textContent = '准备就绪，开启仪表盘...'

        setTimeout(() => {
            const overlay = document.getElementById('loading-overlay')
            overlay.style.transition = 'all 0.8s cubic-bezier(0.4, 0, 0.2, 1)'
            overlay.style.opacity = '0'
            overlay.style.backdropFilter = 'blur(0px)'

            setTimeout(() => {
                overlay.classList.add('hidden')
                // 恢复样式供下次使用
                overlay.style.opacity = ''
                overlay.style.backdropFilter = ''
                guide.classList.remove('hidden')
                guide.style.opacity = ''
                guide.style.transform = ''
                document.getElementById('processing-status').classList.add('hidden')
            }, 800)

            // 执行初始渲染
            onFilterChange()
        }, 1000)

    } catch (err) {
        console.error('加载数据失败:', err)
        alert('控制台解析异常：' + (err.message || '文件格式不支持'))
        document.getElementById('upload-guide').classList.remove('hidden')
        document.getElementById('processing-status').classList.add('hidden')
    }
}

/**
 * 初始化所有多选组件
 */
function initAllMultiSelects() {
    // 1. 区域
    multiSelects.regions = createMultiSelect('filter-region-container', '全部区域', getRegions(), (vals) => {
        filters.regions = vals
        onFilterChange()
    })

    // 2. Division
    multiSelects.division = createMultiSelect('filter-division-container', '全部Division', getLevelValues(0), (vals) => {
        filters.division = vals
        // 级联重置下级
        filters.category = ['ALL']
        filters.group = ['ALL']
        filters.subgroup = ['ALL']
        updateCascade()
        onFilterChange()
    })

    // 3. 品类
    multiSelects.category = createMultiSelect('filter-category-container', '全部品类', [], (vals) => {
        filters.category = vals
        filters.group = ['ALL']
        filters.subgroup = ['ALL']
        updateCascade()
        onFilterChange()
    })

    // 4. 中类
    multiSelects.group = createMultiSelect('filter-group-container', '全部中类', [], (vals) => {
        filters.group = vals
        filters.subgroup = ['ALL']
        updateCascade()
        onFilterChange()
    })

    // 5. 小类
    multiSelects.subgroup = createMultiSelect('filter-subgroup-container', '全部小类', [], (vals) => {
        filters.subgroup = vals
        onFilterChange()
    })

    // 清除筛选按钮
    document.getElementById('btn-clear-filter').addEventListener('click', () => {
        filters = {
            regions: ['ALL'],
            division: ['ALL'],
            category: ['ALL'],
            group: ['ALL'],
            subgroup: ['ALL']
        }
        updateCascade()
        onFilterChange()
    })

    // 全局点击关闭下拉
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.multi-select-container')) {
            document.querySelectorAll('.multi-select-container').forEach(c => c.classList.remove('active'))
        }
    })

    // 初始化级联
    updateCascade()
}

/**
 * 级联更新候选项
 */
function updateCascade() {
    const dataFilters = {}
    if (!filters.division.includes('ALL')) dataFilters[LEVEL_FIELDS[0]] = filters.division

    // 更新品类
    const cats = getLevelValues(1, dataFilters)
    multiSelects.category.updateOptions(cats, filters.category)

    // 更新中类
    if (!filters.category.includes('ALL')) dataFilters[LEVEL_FIELDS[1]] = filters.category
    const grps = getLevelValues(2, dataFilters)
    multiSelects.group.updateOptions(grps, filters.group)

    // 更新小类
    if (!filters.group.includes('ALL')) dataFilters[LEVEL_FIELDS[2]] = filters.group
    const subs = getLevelValues(3, dataFilters)
    multiSelects.subgroup.updateOptions(subs, filters.subgroup)
}

/**
 * 创建多选组件
 */
function createMultiSelect(containerId, placeholder, options, onChange) {
    const container = document.getElementById(containerId)
    container.classList.add('multi-select-container')

    let currentOptions = options
    let selectedValues = ['ALL']

    const render = () => {
        const displayText = selectedValues.includes('ALL') ? placeholder :
            (selectedValues.length > 2 ? `已选 ${selectedValues.length} 项` : selectedValues.join(', '))

        container.innerHTML = `
            <div class="multi-select-trigger">
                <span class="multi-select-trigger-text ${selectedValues.includes('ALL') ? 'placeholder' : ''}">${displayText}</span>
            </div>
            <div class="multi-select-dropdown">
                <div class="multi-select-item" data-value="ALL">
                    <input type="checkbox" ${selectedValues.includes('ALL') ? 'checked' : ''}>
                    <span>${placeholder}</span>
                </div>
                ${currentOptions.map(opt => `
                    <div class="multi-select-item" data-value="${opt}">
                        <input type="checkbox" ${selectedValues.includes(opt) ? 'checked' : ''}>
                        <span>${opt}</span>
                    </div>
                `).join('')}
            </div>
        `

        // 绑定事件
        const trigger = container.querySelector('.multi-select-trigger')
        trigger.onclick = (e) => {
            e.stopPropagation()
            const isActive = container.classList.contains('active')
            document.querySelectorAll('.multi-select-container').forEach(c => c.classList.remove('active'))
            if (!isActive) container.classList.add('active')
        }

        container.querySelectorAll('.multi-select-item').forEach(item => {
            item.onclick = (e) => {
                e.stopPropagation()
                const val = item.dataset.value
                const checkbox = item.querySelector('input')

                if (val === 'ALL') {
                    selectedValues = ['ALL']
                } else {
                    // 取消全部选择
                    const allIdx = selectedValues.indexOf('ALL')
                    if (allIdx > -1) selectedValues.splice(allIdx, 1)

                    const idx = selectedValues.indexOf(val)
                    if (idx > -1) {
                        selectedValues.splice(idx, 1)
                        if (selectedValues.length === 0) selectedValues = ['ALL']
                    } else {
                        selectedValues.push(val)
                    }
                }

                render()
                onChange(selectedValues)
            }
        })
    }

    render()

    return {
        updateOptions: (newOpts, newSelected) => {
            currentOptions = newOpts
            selectedValues = newSelected
            render()
        }
    }
}

/**
 * 筛选变更总调度
 */
function onFilterChange() {
    const productFilter = {}
    if (!filters.division.includes('ALL')) productFilter[LEVEL_FIELDS[0]] = filters.division
    if (!filters.category.includes('ALL')) productFilter[LEVEL_FIELDS[1]] = filters.category
    if (!filters.group.includes('ALL')) productFilter[LEVEL_FIELDS[2]] = filters.group
    if (!filters.subgroup.includes('ALL')) productFilter[LEVEL_FIELDS[3]] = filters.subgroup

    // 同步给子模块
    setCategoryRegions(filters.regions)
    setProductRegions(filters.regions)
    setProductCategoryFilter(productFilter)

    // 构建面包屑路径（多选场景下路径概念弱化，采用"已选"展示）
    const path = []
    LEVEL_FIELDS.forEach((f, i) => {
        const key = ['division', 'category', 'group', 'subgroup'][i]
        const vals = filters[key]
        if (!vals.includes('ALL')) {
            path.push({ field: f, value: vals, label: vals.length > 1 ? `${vals[0]} +${vals.length - 1}` : vals[0] })
        }
    })
    setCategoryPath(path)

    // 更新记录数展示
    const count = getFilteredCount(filters.regions, productFilter)
    const regionLabel = filters.regions.includes('ALL') ? '全部区域' :
        (filters.regions.length > 2 ? `已选 ${filters.regions.length} 区域` : filters.regions.join(', '))
    document.getElementById('record-count').textContent = `当前：${regionLabel} | 共 ${count.toLocaleString()} 条记录`

    // 重新渲染视图
    renderCategoryView()
    renderProductView()
}

init()
