package server

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// citySiteHost 是城市站点（city-old）的固定域名，所有记录共用。
const citySiteHost = "www.guazi.com"

// citySiteSlugs 是城市站点路径段，顺序与需求附件 city-old.json 一致。
// 前端做城市联想、后端做城市校验时共用这一份数据。
var citySiteSlugs = []string{
	"anshan", "anyang", "anqing", "anshun", "aba", "ankang",
	"bj", "baoding", "baotou", "binzhou", "bengbu", "beihai", "baise", "benxi", "baoji",
	"bayanchuoer", "bijie", "bozhou", "baicheng", "baiyin", "baoshan", "baishan", "bazhong",
	"cd", "cq", "cc", "cs", "cangzhou", "changzhou", "changzhi", "chifeng", "chuzhou",
	"chengde", "changde", "chongzuo", "chenzhou", "chaozhou", "chuxiong", "chizhou", "chaoyang",
	"dg", "dl", "dongying", "dezhou", "daqing", "datong", "deyang", "dandong", "dazhou",
	"dali", "dehong", "dingxi", "daxinganling", "diqing",
	"eerduosi", "ezhou", "enshi",
	"foshan", "fz", "fushun", "fuyang", "fuxin", "fangchenggang", "fuzhou",
	"gz", "gy", "ganzhou", "guilin", "guigang", "guangan", "guangyuan", "guyuanshi",
	"hz", "hrb", "hf", "nmg", "huizhou", "handan", "heze", "huaian", "hengshui", "huzhou",
	"huanggang", "hechi", "huainan", "huludao", "hengyang", "hulunbeier", "huaibei",
	"huangshi", "huaihua", "heyuan", "hhe", "hezhou", "haikou", "hebi", "heihe",
	"hanzhong", "huangshan", "hegang", "haidong", "hami",
	"jn", "jinhua", "jining", "jiaxing", "jiangmen", "jilin", "jieyang", "jiamusi",
	"jinzhong", "jinzhou", "jiaozuo", "jingzhou", "jiujiang", "jingdezhen", "jian", "jixi",
	"jingmen", "jincheng", "jiuquan", "jiayuguan", "jinchang", "jiyuanshi",
	"km", "kaifeng", "kashi", "kekedala",
	"linyi", "langfang", "luoyang", "lz", "liuzhou", "lianyungang", "linfen", "luan",
	"liaocheng", "luzhou", "leshan", "liaoyang", "lvilianga", "longyan", "laibin",
	"liangshanceshi", "lishui", "luohe", "liupanshui", "loudi", "liaoyuan", "lijiang",
	"lincang", "lonnan", "linxia", "laiwu",
	"mianyang", "maoming", "meizhou", "meishan", "mudanjiang", "maanshan",
	"nj", "nn", "nc", "nb", "nantong", "nanyang", "nanchong", "ningde", "neijiang",
	"nanping", "nujiang",
	"puyang", "putian", "pingdingshan", "panjin", "pingxiang", "puer", "panzhihua", "pingliang",
	"qd", "quanzhou", "qiqihaer", "qinzhou", "qingyuan", "qinhuangdao", "qujing", "qiannan",
	"quzhou", "qianxinan", "qiandongnan", "qingyanga", "qitaihe", "qianjiang", "qionghai",
	"rizhao",
	"sh", "sz", "sy", "su", "sjz", "shantou", "suqian", "shaoxing", "suihua", "shangqiu",
	"songyuan", "shanwei", "suzhoushi", "shangrao", "siping", "shaoyang", "suining",
	"shiyan", "sanming", "shaoguan", "shuangyashan", "sanmenxia", "shuozhou", "suizhoushi",
	"sanya", "shizuishan", "shangluo", "shennongjia", "shuanghe",
	"tj", "ty", "tangshan", "taian", "jstaizhou", "zjtaizhou", "tieling", "tongliao",
	"tonghua", "tianshui", "tongling", "tongren", "tacheng", "tongchuan", "tianmen", "tiemenguan",
	"wh", "weifang", "wx", "xj", "wenzhou", "wei", "wuhu", "wulanchabu", "weinan", "wuzhou",
	"wenshan", "wuzhong", "wuhai", "wuwei",
	"xa", "xuzhou", "xm", "xinxiang", "xingtai", "xiangyang", "xianyang", "xn", "xuchang",
	"xuancheng", "xinyang", "xiaogan", "xinzhou", "xiangtan", "xianning", "xinyu",
	"xishuangbanna", "xiangxi", "xilinguole", "xiantao",
	"yantai", "yangzhou", "yancheng", "yingkou", "gxyulin", "yinchuan", "yichang", "yibin",
	"yuncheng", "sxyulin", "yueyang", "yangjiang", "yuxi", "yunfu", "yichunshi", "yongzhou",
	"yiyang", "yanbianshi", "yangquan", "yanan", "yinchun", "yaan", "yingtan", "yili",
	"zz", "zhongshan", "zibo", "zhanjiang", "zhuhai", "zhangzhou", "zaozhuang", "zunyi",
	"zhenjiang", "zhaoqing", "zhangjiakou", "zhumadian", "zhangjiajie", "zhoukou", "zigong",
	"zhuzhou", "zhaotong", "ziyang", "zhoushan", "zhangye", "zhongwei",
}

// citySite 是城市站点的对外结构，字段与 packages/shared 的 CITY_SITES 一一对应。
type citySite struct {
	Slug string `json:"slug"`
	Site string `json:"site"`
}

// citySites 由路径段拼出完整站点地址，形如 www.guazi.com/hangzhou/。
var citySites = buildCitySites()

func buildCitySites() []citySite {
	out := make([]citySite, 0, len(citySiteSlugs))
	for _, slug := range citySiteSlugs {
		out = append(out, citySite{Slug: slug, Site: citySiteHost + "/" + slug + "/"})
	}
	return out
}

// citySlugSet 用于 O(1) 判断某个路径段是否属于已知城市。
var citySlugSet = func() map[string]struct{} {
	set := make(map[string]struct{}, len(citySiteSlugs))
	for _, slug := range citySiteSlugs {
		set[slug] = struct{}{}
	}
	return set
}()

// validCitySlug 校验城市站点路径段，供后续需要持久化城市偏好的接口复用。
func validCitySlug(slug string) bool {
	_, ok := citySlugSet[slug]
	return ok
}

// listCitySites 返回全部城市站点，前端据此做城市联想与校验。
func (s *Server) listCitySites(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"host": citySiteHost, "items": citySites})
}

// citySlugOf 从 "www.guazi.com/hangzhou/" 这类地址里取出城市路径段。
func citySlugOf(site string) string {
	trimmed := strings.TrimSpace(site)
	trimmed = strings.TrimPrefix(trimmed, "http://")
	trimmed = strings.TrimPrefix(trimmed, "https://")
	slash := strings.Index(trimmed, "/")
	if slash < 0 {
		return ""
	}
	return strings.Trim(trimmed[slash+1:], "/")
}
