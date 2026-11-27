// 站点配置：如果以后改仓库名 / 换域名，只需要改这个文件（以及 astro.config.mjs 的引用）。
export const REPO_OWNER = 'AzureKyrielight';
export const REPO_NAME = 'scu-comprtition';
export const REPO_BRANCH = 'main';

/** GitHub Pages 的域名（不含路径）。GitHub 用户名/域名不区分大小写，统一用小写。 */
export const SITE = `https://${REPO_OWNER.toLowerCase()}.github.io`;
/** 项目页的路径前缀，必须与仓库名一致（以 / 开头和结尾） */
export const BASE = `/${REPO_NAME}/`;

export const SITE_NAME = '川大竞赛信息站';
export const SITE_DESC =
  '四川大学计算机 / 电子信息类竞赛信息的非官方整理：时间轴、报名截止、往届记录与预计时间。信息以官方通知为准。';

export const GITHUB_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
export const GITHUB_EDIT_BASE = `${GITHUB_URL}/edit/${REPO_BRANCH}`;
export const GITHUB_NEW_BASE = `${GITHUB_URL}/new/${REPO_BRANCH}`;
