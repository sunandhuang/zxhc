// 智行火车票积分签到 (Loon)
// 1. http-request 模式: 在智行 App 里打开积分页/点签到时, 自动保存请求头和请求体到本地存储
// 2. cron 模式: 每天用保存的凭证重放签到请求, 再查一次积分余额, 结果发通知
// 凭证只存在手机本地的 $persistentStore 里, 不出手机。

const SIGN_URL = "https://m.suanya.cn/restapi/soa2/18903/attendanceDay";
const INFO_URL = "https://m.suanya.cn/restapi/soa2/17679/get2020ZtripIntergrationDailyAttendanceInfo";
const KEY_HEADERS = "zxhc_sign_headers";
const KEY_SIGN_BODY = "zxhc_sign_body";
const KEY_INFO_BODY = "zxhc_info_body";
const KEY_CAPTURED_AT = "zxhc_captured_at";

function notify(subtitle, body) {
  $notification.post("智行火车票积分签到", subtitle || "", body || "");
}

function cleanHeaders(headers) {
  const out = {};
  for (const k of Object.keys(headers || {})) {
    const lk = k.toLowerCase();
    if (lk === "content-length" || lk === "host") continue;
    out[k] = headers[k];
  }
  return out;
}

function capture() {
  const url = $request.url || "";
  const headers = cleanHeaders($request.headers);
  const body = $request.body || "";
  if (!body) { $done({}); return; }
  $persistentStore.write(JSON.stringify(headers), KEY_HEADERS);
  if (url.indexOf("attendanceDay") !== -1) {
    $persistentStore.write(body, KEY_SIGN_BODY);
    $persistentStore.write(String(Date.now()), KEY_CAPTURED_AT);
    notify("获取签到凭证: 成功", "之后每天会自动签到, 不用再手动点了");
  } else if (url.indexOf("DailyAttendanceInfo") !== -1) {
    $persistentStore.write(body, KEY_INFO_BODY);
  }
  $done({});
}

function post(url, headers, body) {
  return new Promise((resolve) => {
    $httpClient.post({ url: url, headers: headers, body: body, timeout: 30 }, (err, resp, data) => {
      if (err) { resolve({ error: String(err) }); return; }
      let json = null;
      try { json = JSON.parse(data); } catch (e) {}
      resolve({ status: resp && resp.status, json: json, raw: data });
    });
  });
}

async function signIn() {
  const headersRaw = $persistentStore.read(KEY_HEADERS);
  const signBody = $persistentStore.read(KEY_SIGN_BODY);
  if (!headersRaw || !signBody) {
    notify("签到: 失败", "还没有凭证, 先打开智行积分页手动签到一次");
    $done({});
    return;
  }
  let headers;
  try { headers = JSON.parse(headersRaw); } catch (e) {
    notify("签到: 失败", "保存的凭证损坏, 重新打开智行积分页手动签到一次");
    $done({});
    return;
  }

  const sign = await post(SIGN_URL, headers, signBody);
  let subtitle;
  if (sign.error) {
    subtitle = "签到: 请求失败";
  } else if (sign.json && sign.json.resultCode === 1) {
    subtitle = "签到: 成功";
    if (sign.json.expandCredit) subtitle += ", 膨胀积分 " + sign.json.expandCredit;
  } else if (sign.json && sign.json.resultMessage) {
    subtitle = "签到: " + sign.json.resultMessage;
  } else {
    subtitle = "签到: 未知响应 (HTTP " + sign.status + ")";
  }

  let detail = "";
  const infoBody = $persistentStore.read(KEY_INFO_BODY);
  if (infoBody) {
    const info = await post(INFO_URL, headers, infoBody);
    if (info.json && info.json.credit != null) {
      detail = "当前积分: " + info.json.credit;
    }
  }
  notify(subtitle, detail);
  console.log(subtitle + (detail ? " | " + detail : ""));
  $done({});
}

if (typeof $request !== "undefined" && $request && $request.url) {
  capture();
} else {
  signIn();
}
