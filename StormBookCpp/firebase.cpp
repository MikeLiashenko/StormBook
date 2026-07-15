// firebase.cpp — реализация REST-обёрток. Каждый ответ парсится в QJsonValue и
// отдаётся в колбэк, повторяя поведение `await res.json()` из оригинала.
#include "firebase.h"

#include <QNetworkAccessManager>
#include <QNetworkRequest>
#include <QNetworkReply>
#include <QUrl>
#include <QUrlQuery>

// ═══════════════════════════ FirebaseDb ═══════════════════════════
FirebaseDb::FirebaseDb(QNetworkAccessManager* nam, QObject* parent)
    : QObject(parent), m_nam(nam) {}

QString FirebaseDb::buildUrl(const QString& path) const {
    QString clean = path;
    while (clean.startsWith('/')) clean.remove(0, 1);
    QString url = Config::DB_URL + clean + ".json";
    if (!m_token.isEmpty()) url += "?auth=" + m_token;
    return url;
}

void FirebaseDb::send(const QByteArray& verb, const QString& path,
                      const QJsonValue& body, JsonCallback cb) {
    QNetworkRequest req{ QUrl(buildUrl(path)) };
    req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");

    QByteArray payload;
    if (!body.isNull() && !body.isUndefined()) {
        payload = QJsonDocument(body.isObject() ? QJsonDocument(body.toObject())
                                                : QJsonDocument(body.toArray()))
                      .toJson(QJsonDocument::Compact);
        // Для скалярных значений (bool/строка/число) — сериализуем вручную.
        if (body.isBool() || body.isDouble() || body.isString())
            payload = QJsonDocument::fromVariant(body.toVariant()).toJson(QJsonDocument::Compact);
    }

    QNetworkReply* reply = m_nam->sendCustomRequest(req, verb, payload);
    connect(reply, &QNetworkReply::finished, this, [reply, cb]() {
        reply->deleteLater();
        if (reply->error() != QNetworkReply::NoError) {
            if (cb) cb(false, {}, reply->errorString());
            return;
        }
        QByteArray raw = reply->readAll();
        QJsonParseError perr;
        QJsonDocument doc = QJsonDocument::fromJson(raw, &perr);
        if (perr.error != QJsonParseError::NoError && !raw.isEmpty() && raw != "null") {
            if (cb) cb(false, {}, "JSON parse: " + perr.errorString());
            return;
        }
        QJsonValue val = doc.isObject() ? QJsonValue(doc.object())
                       : doc.isArray()  ? QJsonValue(doc.array())
                                        : QJsonValue::Null;
        if (cb) cb(true, val, {});
    });
}

void FirebaseDb::get(const QString& p, JsonCallback cb)                     { send("GET", p, {}, cb); }
void FirebaseDb::put(const QString& p, const QJsonValue& b, JsonCallback cb){ send("PUT", p, b, cb); }
void FirebaseDb::post(const QString& p, const QJsonValue& b, JsonCallback cb){ send("POST", p, b, cb); }
void FirebaseDb::patch(const QString& p, const QJsonValue& b, JsonCallback cb){ send("PATCH", p, b, cb); }
void FirebaseDb::del(const QString& p, JsonCallback cb)                     { send("DELETE", p, {}, cb); }

// ═══════════════════════════ FirebaseAuth ═══════════════════════════
FirebaseAuth::FirebaseAuth(QNetworkAccessManager* nam, QObject* parent)
    : QObject(parent), m_nam(nam) {}

void FirebaseAuth::call(const QString& endpoint, const QJsonObject& body,
                        std::function<void(AuthResult)> cb) {
    QString url = "https://identitytoolkit.googleapis.com/v1/accounts:" + endpoint
                + "?key=" + Config::API_KEY;
    QNetworkRequest req{ QUrl(url) };
    req.setHeader(QNetworkRequest::ContentTypeHeader, "application/json");

    QNetworkReply* reply = m_nam->post(req, QJsonDocument(body).toJson(QJsonDocument::Compact));
    connect(reply, &QNetworkReply::finished, this, [reply, cb]() {
        reply->deleteLater();
        QByteArray raw = reply->readAll();
        QJsonObject obj = QJsonDocument::fromJson(raw).object();
        AuthResult r;
        if (obj.contains("error")) {
            // Firebase отдаёт { error: { message: "EMAIL_EXISTS" | "INVALID_LOGIN_CREDENTIALS" ... } }
            QString msg = obj["error"].toObject()["message"].toString();
            // Переводим в привычные коды auth/... как в оригинале.
            if (msg.startsWith("EMAIL_EXISTS"))                r.error = "auth/email-already-in-use";
            else if (msg.startsWith("INVALID_EMAIL"))          r.error = "auth/invalid-email";
            else if (msg.startsWith("WEAK_PASSWORD"))          r.error = "auth/weak-password";
            else if (msg.startsWith("EMAIL_NOT_FOUND"))        r.error = "auth/user-not-found";
            else if (msg.startsWith("INVALID_LOGIN_CREDENTIALS") ||
                     msg.startsWith("INVALID_PASSWORD"))       r.error = "auth/invalid-credential";
            else                                               r.error = msg;
        } else {
            r.idToken = obj["idToken"].toString();
            r.localId = obj["localId"].toString();
            r.email   = obj["email"].toString();
        }
        if (cb) cb(r);
    });
}

void FirebaseAuth::signIn(const QString& email, const QString& password,
                          std::function<void(AuthResult)> cb) {
    call("signInWithPassword",
         { {"email", email}, {"password", password}, {"returnSecureToken", true} }, cb);
}

void FirebaseAuth::signUp(const QString& email, const QString& password,
                          std::function<void(AuthResult)> cb) {
    call("signUp",
         { {"email", email}, {"password", password}, {"returnSecureToken", true} }, cb);
}

void FirebaseAuth::updateDisplayName(const QString& idToken, const QString& name,
                                     std::function<void(AuthResult)> cb) {
    call("update",
         { {"idToken", idToken}, {"displayName", name}, {"returnSecureToken", true} }, cb);
}
