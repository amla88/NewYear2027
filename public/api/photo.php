<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

// CORS minimal pour faciliter les tests si besoin
if (isset($_SERVER['HTTP_ORIGIN'])) {
    header('Access-Control-Allow-Origin: ' . $_SERVER['HTTP_ORIGIN']);
    header('Access-Control-Allow-Methods: POST, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function respond(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function sanitizeId(string $raw): string
{
    return preg_replace('/[^a-zA-Z0-9_-]/', '', $raw) ?? '';
}

$uploadsRoot = dirname(__DIR__) . '/uploads/photos';

// Calcul du préfixe web relatif (ex: "" à la racine ou "/newyear2027" en sous-dossier)
$scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/api'));
$baseWebPath = rtrim(preg_replace('#/api$#', '', $scriptDir) ?? '', '/');

if ($_SERVER['REQUEST_METHOD'] === 'DELETE') {
    $rawBody = file_get_contents('php://input');
    $body = json_decode($rawBody ?: '{}', true);
    $imageUrl = is_array($body) ? (string)($body['image_url'] ?? '') : '';

    if ($imageUrl === '') {
        respond(400, ['ok' => false, 'error' => 'URL de photo manquante.']);
    }

    $marker = '/uploads/photos/';
    $pos = strpos($imageUrl, $marker);
    if ($pos === false) {
        respond(400, ['ok' => false, 'error' => 'Chemin de photo invalide.']);
    }

    $relative = substr($imageUrl, $pos + strlen($marker));
    if (str_contains($relative, '..')) {
        respond(400, ['ok' => false, 'error' => 'Chemin interdit.']);
    }

    $targetPath = $uploadsRoot . '/' . $relative;
    if (is_file($targetPath)) {
        @unlink($targetPath);
    }

    respond(200, ['ok' => true]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'Méthode non autorisée.']);
}

$gameId = sanitizeId((string)($_POST['game_id'] ?? ''));
$playerId = sanitizeId((string)($_POST['player_id'] ?? ''));

if ($gameId === '' || $playerId === '') {
    respond(400, ['ok' => false, 'error' => 'Identifiant de jeu ou de joueur manquant.']);
}

if (!isset($_FILES['photo']) || !is_array($_FILES['photo'])) {
    respond(400, ['ok' => false, 'error' => 'Aucun fichier image reçu.']);
}

$file = $_FILES['photo'];
$uploadError = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);

if ($uploadError !== UPLOAD_ERR_OK) {
    $messages = [
        UPLOAD_ERR_INI_SIZE => 'La photo dépasse la taille maximale autorisée par le serveur.',
        UPLOAD_ERR_FORM_SIZE => 'La photo dépasse la taille maximale autorisée.',
        UPLOAD_ERR_PARTIAL => 'Le transfert a été interrompu, réessayez.',
        UPLOAD_ERR_NO_FILE => 'Aucune photo sélectionnée.',
    ];
    respond(400, [
        'ok' => false,
        'error' => $messages[$uploadError] ?? "Erreur lors de l'upload (code $uploadError).",
    ]);
}

$tmpPath = (string)($file['tmp_name'] ?? '');
$size = (int)($file['size'] ?? 0);
$maxBytes = 12 * 1024 * 1024; // 12 Mo

if ($size <= 0 || $size > $maxBytes) {
    respond(400, ['ok' => false, 'error' => 'La photo doit faire moins de 12 Mo.']);
}

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = (string)$finfo->file($tmpPath);

$allowed = [
    'image/jpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
    'image/gif' => 'gif',
];

if (!isset($allowed[$mime])) {
    respond(400, ['ok' => false, 'error' => 'Format non supporté. Utilisez JPG, PNG, WebP ou GIF.']);
}

$ext = $allowed[$mime];
$targetDir = $uploadsRoot . '/' . $gameId;

if (!is_dir($targetDir) && !mkdir($targetDir, 0755, true) && !is_dir($targetDir)) {
    respond(500, ['ok' => false, 'error' => 'Impossible de créer le dossier de stockage sur Ionos.']);
}

// Supprime l'ancienne photo de ce joueur pour ce jeu (1 seule photo par joueur)
$existing = glob($targetDir . '/' . $playerId . '-*');
if (is_array($existing)) {
    foreach ($existing as $oldFile) {
        if (is_file($oldFile)) {
            @unlink($oldFile);
        }
    }
}

$fileName = $playerId . '-' . time() . '.' . $ext;
$destPath = $targetDir . '/' . $fileName;

if (!move_uploaded_file($tmpPath, $destPath)) {
    respond(500, ['ok' => false, 'error' => "Impossible d'enregistrer la photo sur le serveur."]);
}

@chmod($destPath, 0644);

$publicUrl = $baseWebPath . '/uploads/photos/' . $gameId . '/' . $fileName;

respond(200, [
    'ok' => true,
    'url' => $publicUrl,
]);
