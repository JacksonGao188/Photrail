package seed

// worldPOI 是「逐国覆盖」的世界景点种子。与 poiSeeds 分开定义，
// 因为后者的字段更全、并按城市维护行政区划；这里只保留录入与展示所需的最小集合，
// 其余字段（评分 / 门票 / 开放时间 / 最佳季节）在写入时使用统一默认值。
type worldPOI struct {
	Slug     string
	Name     string
	City     string
	Province string
	Country  string
	Category string
	Lat      float64
	Lng      float64
	Desc     string
	Tags     []string
}

// allWorldPOIs 按大洲拼接，避免初始化顺序依赖。
func allWorldPOIs() []worldPOI {
	groups := [][]worldPOI{
		asiaWorldPOIs,
		europeWorldPOIs,
		africaWorldPOIs,
		americasWorldPOIs,
		oceaniaWorldPOIs,
	}
	total := 0
	for _, group := range groups {
		total += len(group)
	}
	all := make([]worldPOI, 0, total)
	for _, group := range groups {
		all = append(all, group...)
	}
	return all
}

var worldPOIs = allWorldPOIs()
