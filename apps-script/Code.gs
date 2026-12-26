/**
 * 拍拍算熱量｜Google Apps Script v3.0 後端（雲端同步 + Gemini AI 安全代理）
 *
 * 設定方式：
 * 1. 在 Apps Script 左側選單點「專案設定（齒輪圖示）」→「指令碼屬性」→「新增指令碼屬性」
 *    - 屬性名稱：GEMINI_API_KEY
 *    - 值：填入你的 Gemini API Key（不會暴露在前端網頁或 GitHub）
 * 2. 點右上角「部署」→「管理部署作業」→ 點選現有部署旁的鉛筆「編輯」→ 版本選「建立新版本」→「部署」
 *    （使用「管理部署作業」更新即可沿用原本的 /exec 網址，不需更換！）
 */

var ALLOWED_MODELS = {
  'gemini-3.5-flash-lite': true,
  'gemini-3.8-flash': true,
  'gemini-helium': true,
};
var DEFAULT_MODEL = 'gemini-3.5-flash-lite';

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents || '{}');
    var action = data.action;

    // ==================== AI PROXY ENDPOINTS (Server-side API Key) ====================
    if (action === 'analyzeFood') {
      return handleAnalyzeFood(data);
    }
    if (action === 'recommendMeal') {
      return handleRecommendMeal(data);
    }
    if (action === 'estimateFood') {
      return handleEstimateFood(data);
    }

    // ==================== GOOGLE SHEET DATA ENDPOINTS ====================
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var userSheet = ss.getSheetByName('Users') || ss.insertSheet('Users');
    var logSheet = ss.getSheetByName('Logs') || ss.insertSheet('Logs');
    var healthSheet = ss.getSheetByName('Health') || ss.insertSheet('Health');
    var favSheet = ss.getSheetByName('Favorites') || ss.insertSheet('Favorites');
    var profileSheet = ss.getSheetByName('Profiles') || ss.insertSheet('Profiles');

    if (userSheet.getLastRow() === 0) userSheet.appendRow(['Username', 'PasswordHash', 'CreatedAt']);
    if (logSheet.getLastRow() === 0) logSheet.appendRow(['LogID', 'Username', 'Date', 'Time', 'MealName', 'Calories', 'Protein', 'Carbs', 'Fat', 'ItemsJSON']);
    if (healthSheet.getLastRow() === 0) healthSheet.appendRow(['Username', 'Date', 'WaterMl', 'WeightKg', 'UpdatedAt']);
    if (favSheet.getLastRow() === 0) favSheet.appendRow(['FavID', 'Username', 'Name', 'Calories', 'Protein', 'Carbs', 'Fat']);
    if (profileSheet.getLastRow() === 0) profileSheet.appendRow(['Username', 'Gender', 'Age', 'HeightCm', 'WeightKg', 'Activity', 'GoalType', 'DailyGoal', 'ProteinGoal', 'CarbsGoal', 'FatGoal', 'UpdatedAt']);

    function fmtDate(val) {
      return val instanceof Date
        ? Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd')
        : String(val);
    }

    function safeCell(val) {
      var str = String(val === undefined || val === null ? '' : val);
      return /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
    }

    function verifyUser(username, passwordHash) {
      if (!username || !passwordHash) return null;
      var target = String(username).trim().toLowerCase();
      var rows = userSheet.getDataRange().getValues();
      for (var i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).trim().toLowerCase() === target) {
          if (String(rows[i][1]) === String(passwordHash)) {
            return String(rows[i][0]).trim();
          }
          return null;
        }
      }
      return null;
    }

    if (action === 'register') {
      var reqUser = String(data.username || '').trim();
      if (!reqUser || !data.passwordHash) {
        return jsonRes({ ok: false, error: '帳號與密碼不可為空' });
      }
      var users = userSheet.getDataRange().getValues();
      for (var i = 1; i < users.length; i++) {
        if (String(users[i][0]).trim().toLowerCase() === reqUser.toLowerCase()) {
          return jsonRes({ ok: false, error: '此帳號已被註冊' });
        }
      }
      userSheet.appendRow([safeCell(reqUser), String(data.passwordHash), new Date().toISOString()]);
      return jsonRes({ ok: true, username: reqUser });
    }

    if (action === 'login') {
      var loginUser = String(data.username || '').trim();
      var rows = userSheet.getDataRange().getValues();
      for (var j = 1; j < rows.length; j++) {
        if (String(rows[j][0]).trim().toLowerCase() === loginUser.toLowerCase()) {
          if (String(rows[j][1]) === String(data.passwordHash)) {
            return jsonRes({ ok: true, username: String(rows[j][0]).trim() });
          }
          return jsonRes({ ok: false, error: '密碼錯誤' });
        }
      }
      return jsonRes({ ok: false, error: '找不到此帳號，請先註冊' });
    }

    // All user data operations require valid username + passwordHash
    var authUser = verifyUser(data.username, data.passwordHash);
    if (!authUser) {
      return jsonRes({ ok: false, error: '驗證失敗，請重新登入帳號' });
    }
    var authUserLower = authUser.toLowerCase();

    if (action === 'addLog') {
      var log = data.log;
      logSheet.appendRow([
        String(log.id), safeCell(authUser), String(data.date), String(log.time || ''), safeCell(log.mealName),
        Math.round(Number(log.calories) || 0), Math.round((Number(log.protein) || 0) * 10) / 10,
        Math.round((Number(log.carbs) || 0) * 10) / 10, Math.round((Number(log.fat) || 0) * 10) / 10,
        JSON.stringify(log.items || [])
      ]);
      return jsonRes({ ok: true });
    }

    if (action === 'getLogs' || action === 'getLogsRange') {
      var logRows = logSheet.getDataRange().getValues();
      var result = [];
      for (var k = 1; k < logRows.length; k++) {
        if (String(logRows[k][1]).trim().toLowerCase() !== authUserLower) continue;
        var rowDate = fmtDate(logRows[k][2]);
        var match = action === 'getLogs'
          ? rowDate === String(data.date)
          : (rowDate >= String(data.startDate) && rowDate <= String(data.endDate));
        if (match) {
          var parsedItems = [];
          try { parsedItems = JSON.parse(logRows[k][9] || '[]'); } catch (err) {}
          result.unshift({
            id: String(logRows[k][0]),
            date: rowDate,
            time: String(logRows[k][3]),
            mealName: String(logRows[k][4]),
            calories: Number(logRows[k][5]) || 0,
            protein: Number(logRows[k][6]) || 0,
            carbs: Number(logRows[k][7]) || 0,
            fat: Number(logRows[k][8]) || 0,
            items: parsedItems,
            thumbnail: null,
            synced: true
          });
        }
      }
      return jsonRes({ ok: true, logs: result });
    }

    if (action === 'deleteLog') {
      var delRows = logSheet.getDataRange().getValues();
      for (var d = delRows.length - 1; d >= 1; d--) {
        if (String(delRows[d][0]) === String(data.logId) && String(delRows[d][1]).trim().toLowerCase() === authUserLower) {
          logSheet.deleteRow(d + 1);
          break;
        }
      }
      return jsonRes({ ok: true });
    }

    if (action === 'saveHealth') {
      var hRows = healthSheet.getDataRange().getValues();
      var updated = false;
      for (var h = 1; h < hRows.length; h++) {
        if (String(hRows[h][0]).trim().toLowerCase() === authUserLower && fmtDate(hRows[h][1]) === String(data.date)) {
          healthSheet.getRange(h + 1, 3, 1, 3).setValues([[Number(data.waterMl) || 0, data.weightKg || '', new Date().toISOString()]]);
          updated = true;
          break;
        }
      }
      if (!updated) {
        healthSheet.appendRow([safeCell(authUser), String(data.date), Number(data.waterMl) || 0, data.weightKg || '', new Date().toISOString()]);
      }
      return jsonRes({ ok: true });
    }

    if (action === 'getHealthRange') {
      var hrRows = healthSheet.getDataRange().getValues();
      var healthMap = {};
      for (var hr = 1; hr < hrRows.length; hr++) {
        if (String(hrRows[hr][0]).trim().toLowerCase() !== authUserLower) continue;
        var hDate = fmtDate(hrRows[hr][1]);
        if (hDate >= String(data.startDate) && hDate <= String(data.endDate)) {
          healthMap[hDate] = {
            waterMl: Number(hrRows[hr][2]) || 0,
            weightKg: hrRows[hr][3] !== '' ? Number(hrRows[hr][3]) : null
          };
        }
      }
      return jsonRes({ ok: true, health: healthMap });
    }

    if (action === 'saveFavorite') {
      var fav = data.favorite;
      favSheet.appendRow([String(fav.id), safeCell(authUser), safeCell(fav.name), Number(fav.calories) || 0, Number(fav.protein) || 0, Number(fav.carbs) || 0, Number(fav.fat) || 0]);
      return jsonRes({ ok: true });
    }

    if (action === 'getFavorites') {
      var fRows = favSheet.getDataRange().getValues();
      var favs = [];
      for (var f = 1; f < fRows.length; f++) {
        if (String(fRows[f][1]).trim().toLowerCase() === authUserLower) {
          favs.push({
            id: String(fRows[f][0]),
            name: String(fRows[f][2]),
            calories: Number(fRows[f][3]) || 0,
            protein: Number(fRows[f][4]) || 0,
            carbs: Number(fRows[f][5]) || 0,
            fat: Number(fRows[f][6]) || 0
          });
        }
      }
      return jsonRes({ ok: true, favorites: favs });
    }

    if (action === 'deleteFavorite') {
      var dfRows = favSheet.getDataRange().getValues();
      for (var df = dfRows.length - 1; df >= 1; df--) {
        if (String(dfRows[df][0]) === String(data.favId) && String(dfRows[df][1]).trim().toLowerCase() === authUserLower) {
          favSheet.deleteRow(df + 1);
          break;
        }
      }
      return jsonRes({ ok: true });
    }

    if (action === 'saveProfile') {
      var p = data.profile || {};
      var m = data.macroGoals || {};
      var rowVals = [
        safeCell(authUser),
        String(p.gender || 'male'),
        Number(p.age) || 28,
        Number(p.height) || 170,
        Number(p.weight) || 65,
        String(p.activity || '1.375'),
        String(p.goalType || 'maintain'),
        Math.round(Number(data.dailyGoal) || 2000),
        Math.round(Number(m.protein) || 125),
        Math.round(Number(m.carbs) || 225),
        Math.round(Number(m.fat) || 67),
        new Date().toISOString()
      ];
      var pRows = profileSheet.getDataRange().getValues();
      var pUpdated = false;
      for (var pr = 1; pr < pRows.length; pr++) {
        if (String(pRows[pr][0]).trim().toLowerCase() === authUserLower) {
          profileSheet.getRange(pr + 1, 1, 1, rowVals.length).setValues([rowVals]);
          pUpdated = true;
          break;
        }
      }
      if (!pUpdated) {
        profileSheet.appendRow(rowVals);
      }
      return jsonRes({ ok: true });
    }

    if (action === 'getProfile') {
      var gpRows = profileSheet.getDataRange().getValues();
      for (var gp = 1; gp < gpRows.length; gp++) {
        if (String(gpRows[gp][0]).trim().toLowerCase() === authUserLower) {
          return jsonRes({
            ok: true,
            profile: {
              gender: String(gpRows[gp][1] || 'male'),
              age: Number(gpRows[gp][2]) || 28,
              height: Number(gpRows[gp][3]) || 170,
              weight: Number(gpRows[gp][4]) || 65,
              activity: String(gpRows[gp][5] || '1.375'),
              goalType: String(gpRows[gp][6] || 'maintain'),
              dailyGoal: Number(gpRows[gp][7]) || 2000,
              macroGoals: {
                protein: Number(gpRows[gp][8]) || 125,
                carbs: Number(gpRows[gp][9]) || 225,
                fat: Number(gpRows[gp][10]) || 67
              }
            }
          });
        }
      }
      return jsonRes({ ok: true, profile: null });
    }

    return jsonRes({ ok: false, error: '未知的操作' });
  } catch (err) {
    return jsonRes({ ok: false, error: err.toString() });
  }
}

function getGeminiApiKey() {
  var key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  return key ? String(key).trim() : '';
}

function callGeminiServer(model, payload) {
  var apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('伺服器尚未設定 GEMINI_API_KEY（請至 Apps Script 指令碼屬性設定）');
  }
  var safeModel = ALLOWED_MODELS[model] ? model : DEFAULT_MODEL;
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(safeModel) + ':generateContent';

  var resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': apiKey },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  var code = resp.getResponseCode();
  var text = resp.getContentText();
  var json = {};
  try { json = JSON.parse(text); } catch (e) {}

  if (code < 200 || code >= 300) {
    var msg = (json && json.error && json.error.message) ? json.error.message : ('Gemini HTTP ' + code);
    throw new Error(msg);
  }

  var parts = json && json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts;
  if (!parts || !parts.length) {
    throw new Error('AI 未回傳有效資料');
  }

  var answerText = '';
  for (var i = 0; i < parts.length; i++) {
    if (!parts[i].thought && typeof parts[i].text === 'string' && parts[i].text.trim()) {
      answerText += parts[i].text;
    }
  }
  if (!answerText) {
    for (var j = 0; j < parts.length; j++) {
      if (typeof parts[j].text === 'string' && parts[j].text.trim()) {
        answerText += parts[j].text;
      }
    }
  }
  if (!answerText) throw new Error('AI 未回傳有效資料');

  var cleaned = answerText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(cleaned);
}

function handleAnalyzeFood(data) {
  if (!data.imageBase64) {
    return jsonRes({ ok: false, error: '缺少圖片資料' });
  }
  var isLabelMode = data.scanMode === 'label';
  var notes = String(data.notes || '').trim().slice(0, 300);

  var promptText = isLabelMode
    ? '你是一位專業的台灣營養標示 OCR 解析專家。請仔細讀取照片中的「營養標示」表格（包含每一份量、本包裝含幾份、熱量、蛋白質、碳水化合物、脂肪），並計算整份包裝或使用者指定份量的精準數值。' +
      (notes ? '\n使用者補充說明：' + notes : '') +
      '\n請以繁體中文輸出 JSON，box_2d 為 [ymin, xmin, ymax, xmax]（0~1000 座標）。'
    : '你是一位熟悉台灣飲食（便當、自助餐、小吃、手搖飲、餐廳料理）的專業營養師與視覺辨識專家。\n' +
      '請辨識照片中每一道獨立的食物，估算其合理份量、熱量 (kcal)、蛋白質 (g)、碳水化合物 (g)、脂肪 (g)，並精準標出每道食物在照片中的位置座標 box_2d：[ymin, xmin, ymax, xmax]（數值範圍 0～1000）。' +
      (notes ? '\n使用者補充說明（請務必納入計算）：' + notes : '') +
      '\n請以繁體中文回覆結構化 JSON，並提供一句實用簡短的營養師建議。';

  var payload = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: promptText },
          { inlineData: { mimeType: 'image/jpeg', data: String(data.imageBase64) } }
        ]
      }
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          mealName: { type: 'STRING', description: '整份餐點的簡短中文名稱' },
          nutritionAdvice: { type: 'STRING', description: '一句簡短實用的台灣營養師建議' },
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                name: { type: 'STRING', description: '單品名稱（簡潔易讀）' },
                portion: { type: 'STRING', description: '預估份量，如 1 碗、1 份' },
                calories: { type: 'NUMBER' },
                protein: { type: 'NUMBER' },
                carbs: { type: 'NUMBER' },
                fat: { type: 'NUMBER' },
                box_2d: {
                  type: 'ARRAY',
                  items: { type: 'INTEGER' },
                  description: '[ymin, xmin, ymax, xmax] in 0-1000 coordinates'
                }
              },
              required: ['name', 'portion', 'calories', 'protein', 'carbs', 'fat', 'box_2d']
            }
          }
        },
        required: ['mealName', 'nutritionAdvice', 'items']
      }
    }
  };

  var parsed = callGeminiServer(data.model, payload);
  if (!parsed || !Array.isArray(parsed.items)) {
    return jsonRes({ ok: false, error: 'AI 回傳格式異常' });
  }
  return jsonRes({ ok: true, result: parsed });
}

function handleRecommendMeal(data) {
  var remCal = Math.max(200, Math.min(3000, Math.round(Number(data.remCal) || 500)));
  var remPro = Math.max(10, Math.min(200, Math.round(Number(data.remPro) || 30)));
  var venue = String(data.venue || '7-11 / 全家超商').slice(0, 60);

  var prompt = '你是一位台灣營養師。使用者今天剩餘熱量預算約 ' + remCal + ' kcal，蛋白質還差約 ' + remPro + ' g。\n' +
    '請針對「' + venue + '」推薦 3 個具體、在台灣真實買得到的餐點搭配組合，讓總熱量接近但不超過 ' + remCal + ' kcal，並優先補足蛋白質。請用繁體中文回覆 JSON。';

  var payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          options: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                title: { type: 'STRING', description: '組合名稱，例如：7-11 高蛋白輕食組' },
                detail: { type: 'STRING', description: '具體品項清單與挑選小技巧' },
                calories: { type: 'NUMBER' },
                protein: { type: 'NUMBER' },
                carbs: { type: 'NUMBER' },
                fat: { type: 'NUMBER' }
              },
              required: ['title', 'detail', 'calories', 'protein', 'carbs', 'fat']
            }
          }
        },
        required: ['options']
      }
    }
  };

  var parsed = callGeminiServer(data.model, payload);
  return jsonRes({ ok: true, options: (parsed && parsed.options) || [] });
}

function handleEstimateFood(data) {
  var name = String(data.name || '').trim().slice(0, 100);
  var portion = String(data.portion || '1 份').trim().slice(0, 40);
  if (!name) {
    return jsonRes({ ok: false, error: '請先輸入食物名稱' });
  }

  var prompt = '你是一位熟悉台灣外食、超商、手搖飲、早餐店與餐廳料理的營養師。\n' +
    '請估算「' + name + '」（份量：' + portion + '）的合理熱量 (kcal)、蛋白質 (g)、碳水化合物 (g)、脂肪 (g)，並給出更清楚的標準份量描述。\n' +
    '請直接以繁體中文回覆結構化 JSON。';

  var payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING', description: '食物名稱' },
          portion: { type: 'STRING', description: '份量描述，例如 1 碗、1 杯(500ml)' },
          calories: { type: 'NUMBER' },
          protein: { type: 'NUMBER' },
          carbs: { type: 'NUMBER' },
          fat: { type: 'NUMBER' }
        },
        required: ['name', 'portion', 'calories', 'protein', 'carbs', 'fat']
      }
    }
  };

  var parsed = callGeminiServer(DEFAULT_MODEL, payload);
  return jsonRes({ ok: true, item: parsed });
}

function authorizeExternal() {
  UrlFetchApp.fetch('https://www.google.com', { muteHttpExceptions: true });
}

function jsonRes(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
