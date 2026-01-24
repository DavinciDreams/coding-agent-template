#!/usr/bin/env node

const crypto = require('crypto');

/**
 * Generate a random secret in base64 format
 * @param {number} bytes - Number of bytes to generate (default: 32)
 * @returns {string} Base64 encoded random string
 */
function generateBase64Secret(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64');
}

/**
 * Generate a random secret in hex format
 * @param {number} bytes - Number of bytes to generate (default: 32)
 * @returns {string} Hex encoded random string
 */
function generateHexSecret(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generate a random alphanumeric string
 * @param {number} length - Length of the string to generate (default: 32)
 * @returns {string} Random alphanumeric string
 */
function generateAlphanumericSecret(length = 32) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/**
 * Generate a random UUID v4
 * @returns {string} UUID v4
 */
function generateUUID() {
  return crypto.randomUUID();
}

/**
 * Generate a random password with special characters
 * @param {number} length - Length of the password (default: 32)
 * @returns {string} Random password
 */
function generatePassword(length = 32) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+-=[]{}|;:,.<>?';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/**
 * Generate a JWT secret (HS256 compatible)
 * @returns {string} JWT secret
 */
function generateJWTSecret() {
  return crypto.randomBytes(64).toString('base64');
}

/**
 * Generate an encryption key (AES-256 compatible)
 * @returns {string} Hex encoded encryption key
 */
function generateEncryptionKey() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Generate a random API key
 * @returns {string} API key
 */
function generateAPIKey() {
  const prefix = 'sk_';
  const randomPart = crypto.randomBytes(24).toString('base64').replace(/[+/=]/g, '');
  return prefix + randomPart;
}

// Command line interface
const args = process.argv.slice(2);
const type = args[0] || 'all';

console.log('\n🔐 OpenSSL-style Secrets Generator\n');

switch (type) {
  case 'base64':
    console.log('Base64 Secret (32 bytes):');
    console.log(generateBase64Secret());
    break;

  case 'hex':
    console.log('Hex Secret (32 bytes):');
    console.log(generateHexSecret());
    break;

  case 'alphanumeric':
    console.log('Alphanumeric Secret (32 chars):');
    console.log(generateAlphanumericSecret());
    break;

  case 'uuid':
    console.log('UUID v4:');
    console.log(generateUUID());
    break;

  case 'password':
    console.log('Password (32 chars):');
    console.log(generatePassword());
    break;

  case 'jwt':
    console.log('JWT Secret (HS256):');
    console.log(generateJWTSecret());
    break;

  case 'encryption':
    console.log('Encryption Key (AES-256):');
    console.log(generateEncryptionKey());
    break;

  case 'apikey':
    console.log('API Key:');
    console.log(generateAPIKey());
    break;

  case 'all':
  default:
    console.log('Base64 Secret (32 bytes):');
    console.log(generateBase64Secret());
    console.log('\nHex Secret (32 bytes):');
    console.log(generateHexSecret());
    console.log('\nAlphanumeric Secret (32 chars):');
    console.log(generateAlphanumericSecret());
    console.log('\nUUID v4:');
    console.log(generateUUID());
    console.log('\nPassword (32 chars):');
    console.log(generatePassword());
    console.log('\nJWT Secret (HS256):');
    console.log(generateJWTSecret());
    console.log('\nEncryption Key (AES-256):');
    console.log(generateEncryptionKey());
    console.log('\nAPI Key:');
    console.log(generateAPIKey());
    break;
}

console.log('\n');
