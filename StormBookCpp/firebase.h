// firebase.h — обёртка над Firebase (Auth REST + Realtime Database REST).
// Повторяет схему из StormBookExe.html: тот же apiKey и databaseURL.
// Никакого Firebase SDK — только HTTP через QNetworkAccessManager, как в вебе через fetch.
#pragma once

#include <QObject>
#include <QString>
#include <QJsonObject>
#include <QJsonDocument>
#include <QJsonValue>
#include <functional>

class QNetworkAccessManager;
class QNetworkReply;

// Конфигурация проекта sqisystem (публичные значения — как в веб-клиенте).
namespace Config {
    // apiKey НЕ секретный: он вшивается в любой веб-клиент Firebase.
    static const QString API_KEY   = "AIzaSyAqlfyPr5eryZSHxXvDQcJg-fVkPy47KVU";
    static const QString DB_URL    = "https://sqisystem-default-rtdb.europe-west1.firebasedatabase.app/";
    static const QString ADMIN_USERNAME = "thunder"; // сайт-админ по позывному
}

// Тип колбэка: (успех, распарсенный JSON, текст ошибки)
using JsonCallback = std::function<void(bool ok, QJsonValue data, QString error)>;

// ─────────────────────────── Realtime Database ───────────────────────────
// GET/PUT/POST/PATCH/DELETE к путям вида `${DB_URL}path.json`, как в оригинале.
class FirebaseDb : public QObject {
    Q_OBJECT
public:
    explicit FirebaseDb(QNetworkAccessManager* nam, QObject* parent = nullptr);

    // idToken добавляется как ?auth=... к каждому запросу, если он задан.
    void setAuthToken(const QString& token) { m_token = token; }

    void get(const QString& path, JsonCallback cb);
    void put(const QString& path, const QJsonValue& body, JsonCallback cb);
    void post(const QString& path, const QJsonValue& body, JsonCallback cb); // push-id
    void patch(const QString& path, const QJsonValue& body, JsonCallback cb);
    void del(const QString& path, JsonCallback cb);

private:
    QString buildUrl(const QString& path) const;
    void send(const QByteArray& verb, const QString& path, const QJsonValue& body, JsonCallback cb);

    QNetworkAccessManager* m_nam;
    QString m_token;
};

// ─────────────────────────── Firebase Auth (Identity Toolkit REST) ───────────────────────────
struct AuthResult {
    QString idToken;
    QString localId;   // uid
    QString email;
    QString error;     // код ошибки Firebase (auth/...), пусто при успехе
    bool ok() const { return error.isEmpty() && !idToken.isEmpty(); }
};

class FirebaseAuth : public QObject {
    Q_OBJECT
public:
    explicit FirebaseAuth(QNetworkAccessManager* nam, QObject* parent = nullptr);

    void signIn(const QString& email, const QString& password, std::function<void(AuthResult)> cb);
    void signUp(const QString& email, const QString& password, std::function<void(AuthResult)> cb);
    // Установка displayName (позывного) после регистрации.
    void updateDisplayName(const QString& idToken, const QString& name, std::function<void(AuthResult)> cb);

private:
    void call(const QString& endpoint, const QJsonObject& body, std::function<void(AuthResult)> cb);
    QNetworkAccessManager* m_nam;
};
