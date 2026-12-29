export const PLATFORM_CONFIGS = {
  xhs: {
    id: 'xhs',
    name: '小红书',
    originPattern: 'https://creator.xiaohongshu.com/*',
    publishUrl: 'https://creator.xiaohongshu.com/publish/publish?source=official',
    publishUrlMatch: '/publish/publish',
    manageUrl: 'https://creator.xiaohongshu.com/new/note-manager',
    manageUrlMatch: '/new/note-manager',
    analyticsUrl: 'https://creator.xiaohongshu.com/statistics/data-analysis',
    analyticsUrlMatch: '/statistics/data-analysis',
    maxTitleLength: 20,
    maxImages: 18,
    accentColor: '#ff2442',
  },
  douyin: {
    id: 'douyin',
    name: '抖音',
    originPattern: 'https://creator.douyin.com/*',
    publishUrl: 'https://creator.douyin.com/creator-micro/content/upload',
    imagePublishUrl: 'https://creator.douyin.com/creator-micro/content/upload?default-tab=3',
    publishUrlMatch: '/creator-micro/content/upload',
    manageUrl: 'https://creator.douyin.com/creator-micro/content/manage',
    manageUrlMatch: '/creator-micro/content/manage',
    collectionManageUrl: 'https://creator.douyin.com/creator-micro/content/manage?tab=collections',
    collectionCreateUrl: 'https://creator.douyin.com/creator-micro/content/collection/create',
    maxTitleLength: 30,
    maxImages: 35,
    accentColor: '#fe2c55',
  },
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    originPattern: 'https://www.instagram.com/*',
    publishUrl: 'https://www.instagram.com/',
    publishUrlMatch: 'instagram.com/',
    manageUrl: 'https://www.instagram.com/',
    manageUrlMatch: 'instagram.com/',
    maxTitleLength: 0,
    maxCaptionLength: 2200,
    maxImages: 10,
    accentColor: '#e1306c',
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    originPattern: 'https://studio.youtube.com/*',
    publishUrl: 'https://studio.youtube.com/',
    publishUrlMatch: 'studio.youtube.com/',
    manageUrl: 'https://studio.youtube.com/',
    manageUrlMatch: '/videos/',
    maxTitleLength: 100,
    maxCaptionLength: 5000,
    maxImages: 1,
    accentColor: '#ff0000',
  },
  x: {
    id: 'x',
    name: 'X (Twitter)',
    originPattern: 'https://x.com/*',
    publishUrl: 'https://x.com/compose/post',
    publishUrlMatch: '/compose/post',
    manageUrl: 'https://x.com/home',
    manageUrlMatch: 'x.com/',
    maxTitleLength: 0,
    maxCaptionLength: 280,
    maxImages: 4,
    accentColor: '#1d9bf0',
  },
  bilibili: {
    id: 'bilibili',
    name: 'B站',
    originPattern: 'https://member.bilibili.com/*',
    publishUrl: 'https://member.bilibili.com/platform/upload/video/frame',
    publishUrlMatch: '/platform/upload/video',
    manageUrl: 'https://member.bilibili.com/platform/upload-manager/article',
    manageUrlMatch: '/platform/upload-manager/article',
    maxTitleLength: 80,
    maxCaptionLength: 2000,
    maxImages: 1,
    accentColor: '#fb7299',
  },
  wechat: {
    id: 'wechat',
    name: '微信公众号',
    originPattern: 'https://mp.weixin.qq.com/*',
    publishUrl: 'https://mp.weixin.qq.com/',
    publishUrlMatch: 'appmsg_edit_v2',
    manageUrl: 'https://mp.weixin.qq.com/',
    manageUrlMatch: 'appmsgpublish',
    maxTitleLength: 64,
    maxCaptionLength: 20000,
    maxImages: 20,
    accentColor: '#07c160',
  },
}

export const DEFAULT_PLATFORM_SELECTORS = {
  xhs: {
    videoTabTexts: ['上传视频'],
    imageTabTexts: ['上传图文'],
    tabItemSelectors: ['.creator-tab', '[role="tab"]'],
    videoFileInput: [
      'input.upload-input[type="file"]',
      'input[type="file"][accept*=".mp4"]',
      'input[type="file"][accept*="video"]',
      'input[type="file"]',
    ],
    imageFileInput: [
      'input[type="file"][accept*="image"]',
      'input[type="file"][accept*=".png"]',
      'input.upload-input[type="file"]',
      'input[type="file"]',
    ],
    titleInput: [
      'input.d-text[placeholder*="填写标题"]',
      'input[placeholder*="填写标题"]',
      'input[placeholder*="标题"]',
      'input.d-text',
    ],
    bodyEditor: [
      '.tiptap.ProseMirror[contenteditable="true"]',
      '.ProseMirror[contenteditable="true"]',
      '.ql-editor[contenteditable="true"]',
      '[contenteditable="true"]',
    ],
    topicItemSelectors: [
      '#creator-editor-topic-container .item.is-selected',
      '#creator-editor-topic-container .item',
    ],
    // 视频封面弹窗（Chrome DevTools 实测：.cover-plugin-title「设置封面」是静态标题，真实入口是 .cover-edit-entry-text「编辑封面」）
    coverTriggerSelectors: [
      '.cover-edit-entry-text',
      '.cover-edit-entry',
    ],
    coverTriggerTexts: ['编辑封面', '修改封面', '更换封面'],
    coverModalSelectors: [
      '.main-cover-editor-modal',
      '.cover-modal',
      '.d-modal',
    ],
    coverFileInput: [
      '.main-cover-editor-modal .upload-btn input[type="file"]',
      '.cover-modal input[type="file"][accept*="image"]',
      '.d-modal input[type="file"][accept*="image"]',
    ],
    coverUploadTabTexts: ['上传封面', '本地上传'],
    coverConfirmTexts: ['完成', '确定', '确认'],
    // 元信息：定时发布 / 可见范围 / 原创声明 / 允许正文复制（Chrome DevTools 实测）
    scheduleSwitch: [
      '.post-time-wrapper .d-switch-simulator',
      '.post-time-switch-container input[type="checkbox"]',
    ],
    scheduleInput: [
      '.post-time-wrapper .d-datepicker-input-filter input.d-text',
      '.post-time-wrapper input.d-text',
      'input[placeholder*="选择日期"]',
    ],
    visibilitySelect: [
      '.permission-card-wrapper .d-select-wrapper',
      '.permission-card-select',
    ],
    visibilityLabels: {
      public: '公开可见',
      friends: '仅互关好友可见',
      private: '仅自己可见',
    },
    originalSwitch: [
      '.original-wrapper .d-switch-simulator',
      '.original-wrapper input[type="checkbox"]',
    ],
    originalModalCheckbox: [
      '.d-modal-content .d-checkbox-simulator',
      '.d-modal-content input[type="checkbox"]',
    ],
    originalModalConfirmText: '声明原创',
    allowCopyText: '允许正文复制',
    declarationSelect: [
      '.declaration-control .d-select-wrapper',
      '.declaration-control .d-select',
    ],
    declarationDropdown: '.declaration-drop-down',
    aiGeneratedLabel: '笔记含AI合成内容',
    // 合集（Chrome DevTools 实测：未选时是 .collection-plugin-button，已选后变为 .collection-plugin-choose）
    collectionTrigger: ['.collection-plugin-button', '.collection-plugin-choose'],
    collectionPopover: '.collection-plugin-popover-content',
    collectionItem: '.collection-plugin-popover-content .item',
    collectionCreateTrigger: '.collection-plugin-popover-content .popover-footer',
    collectionCreateModal: '.create-collection-form',
    collectionNameInput: [
      '.create-collection-input input.d-text',
      '.create-collection-form input[type="text"]',
    ],
    collectionDescInput: [
      '.create-collection-textarea textarea.d-text',
      '.create-collection-form textarea',
    ],
    collectionCreateConfirm: [
      '.d-modal-content button.create-btn',
    ],
    collectionCreateConfirmText: '创建并加入',
    loginUrlPatterns: ['/login', '/passport'],
    loginFormSelectors: [
      'input[placeholder*="手机号"]',
      '.login-box-container',
      '[class*="login-container"]',
    ],
    captchaSelectors: [
      '[class*="red-captcha"]',
      '[class*="captcha-modal"]',
      'iframe[src*="captcha"]',
    ],
    // 作品数据只读选择器（Chrome DevTools 实测）
    analytics: {
      noteCard: '.note-card',
      noteTitle: '.note-card__title',
      noteTime: '.note-card__row--time',
      noteCover: '.note-card__cover',
      noteStat: '.note-card__stat',
      noteStickyBadge: '.note-card__cover-top-badge',
      noteRedTag: '.note-card__tag--red',
      listScrollContainer: '.content',
      dataTableHeaders: 'thead th',
      dataTableRows: 'tbody tr',
    },
  },

  douyin: {
    videoTabTexts: ['发布视频', '上传视频'],
    imageTabTexts: ['发布图文', '上传图文'],
    tabItemSelectors: [
      '[class*="tab-item"]',
      '.semi-tabs-tab',
      '[role="tab"]',
    ],
    videoFileInput: [
      'input[type="file"][accept*="video"]',
      'input[type="file"][accept*=".mp4"]',
      'input[type="file"]',
    ],
    imageFileInput: [
      'input[type="file"][accept*="image"]',
      'input[type="file"][accept*=".png"]',
      'input[type="file"][accept*=".jpg"]',
      'input[type="file"]',
    ],
    titleInput: [
      'input.semi-input[placeholder*="添加作品标题"]',
      'input[placeholder*="填写作品标题"]',
      'input[placeholder*="作品标题"]',
      'input[placeholder*="标题"]',
      '.semi-input-wrapper input',
    ],
    bodyEditor: [
      '.zone-container[contenteditable="true"]',
      '[contenteditable="true"][data-placeholder*="添加作品描述"]',
      '[contenteditable="true"][data-placeholder*="作品简介"]',
      '.notranslate[contenteditable="true"]',
      '[contenteditable="true"]',
    ],
    topicItemSelectors: [
      '.mention-suggest-mount-dom [class*="tag-hash"]',
      '.mention-suggest-mount-dom [class*="tag-"]',
    ],
    // 封面弹窗有「设置竖封面 (3:4)」「设置横封面 (4:3)」两个步骤；
    // 左侧「AI封面 -> 生成参考图」也有一个 semi-upload-hidden-input，必须限定在 selectArea- 内
    coverTriggerSelectors: [
      '[class*="coverControl-"] [class*="cover-"]',
    ],
    coverTriggerTexts: ['选择封面', '编辑封面', '设置封面', '更换封面'],
    coverModalSelectors: [
      '.dy-creator-content-modal-content',
      '[role="dialog"]',
    ],
    coverFileInput: [
      '[role="dialog"] [class*="selectArea-"] input.semi-upload-hidden-input',
      '[role="dialog"] [class*="selectArea-"] input[type="file"][accept*="image"]',
      '[role="dialog"] [class*="selectArea-"] input[type="file"]',
    ],
    coverDualSteps: {
      stepSelector: '[class*="step-"]',
      activeClassPart: 'step-active',
      verticalText: '设置竖封面',
      horizontalText: '设置横封面',
      inputSelector: '[class*="selectArea-"] input.semi-upload-hidden-input, [class*="selectArea-"] input[type="file"]',
    },
    coverUploadTabTexts: ['上传封面', '本地上传'],
    coverConfirmTexts: ['完成', '确定', '确认'],
    // 元信息：定时发布 / 谁可以看 / 保存权限（Chrome DevTools 实测）
    scheduleRadioText: '定时发布',
    immediateRadioText: '立即发布',
    scheduleInput: [
      'input[placeholder="日期和时间"]',
      'input[placeholder*="日期"]',
      '.semi-datepicker-input input',
    ],
    visibilityLabels: {
      public: '公开',
      friends: '好友可见',
      private: '仅自己可见',
    },
    allowSaveLabels: {
      allow: '允许',
      disallow: '不允许',
    },
    // 合集（Chrome DevTools 实测：发布页下拉选合集 + /content/collection/create 新建合集）
    collectionWrap: ['[class*="mix-sel-wrap-"]'],
    collectionDropdown: '.mix-dropdown',
    collectionOption: '.mix-dropdown .semi-select-option',
    collectionCreateTitleInput: [
      'input[placeholder="请输入合集的标题"]',
      'input[placeholder*="合集的标题"]',
    ],
    collectionCreateDescInput: [
      'textarea[placeholder="请输入合集的简介"]',
      'textarea[placeholder*="合集的简介"]',
    ],
    collectionCreateCoverInput: [
      'input[type="file"][class*="upload-btn-input-"]',
      'input[type="file"][accept*="image"]',
    ],
    collectionCreateCropModal: '.semi-modal',
    collectionCreateCropSaveText: '保存',
    collectionCreateSubmit: ['button[class*="btn-create-"]'],
    collectionCreateSubmitText: '创建',
    loginUrlPatterns: ['/login', '/passport', 'sso.douyin.com'],
    loginFormSelectors: [
      '.login-btn',
      '[class*="login-container"]',
      'input[placeholder*="手机号"]',
    ],
    captchaSelectors: [
      '#captcha_container',
      '[class*="captcha_verify"]',
      '[class*="secsdk-captcha"]',
      'iframe[src*="verify"]',
    ],
    // 作品数据只读选择器（Chrome DevTools 实测）
    analytics: {
      workCard: 'article[class*="creator-work-card-"]',
      workTitle: '[class*="creator-work-card__title-"]',
      workPublish: '[class*="creator-work-card__publish-"]',
      workDuration: '[class*="creator-work-card__summary-"]',
      workCoverImg: 'img[class*="creator-work-card__image-"]',
      metricItem: '[class*="metric-item-container-"]',
      metricLabel: '[class*="metric-label-"]',
      metricValue: '[class*="metric-value-"]',
      listScrollContainer: '[class*="list-scroll-"]',
    },
  },

  instagram: {
    // 发布流程（Chrome DevTools 实测：左栏「帖子/创建」→ 子菜单「帖子」→ 对话框 input[type="file"] → 下一步×2 → 说明框）
    createTriggerSelectors: [
      'svg[aria-label="新帖子"]',
      'svg[aria-label="New post"]',
      'svg[aria-label="帖子"]',
      'svg[aria-label="Create"]',
    ],
    createSubmenuTexts: ['帖子', 'Post'],
    nextStepTexts: ['继续', '下一步', 'Next'],
    // 裁剪和封面这两步还没在真实页面上实测，按钮名来自公开资料，都按文字匹配
    wizard: {
      cropLabels: ['Select crop', '选择剪裁', '选择裁剪', '選擇裁切'],
      originalTexts: ['Original', '原始', '原图', '原始比例', '原始尺寸'],
      noticeOkTexts: ['OK', '确定', '好', '好的'],
    },
    videoFileInput: [
      '[role="dialog"] form input[type="file"]',
      '[role="dialog"] input[type="file"]',
      'form input[type="file"]',
      'input[type="file"]',
    ],
    imageFileInput: [
      '[role="dialog"] form input[type="file"]',
      '[role="dialog"] input[type="file"]',
      'form input[type="file"]',
      'input[type="file"]',
    ],
    titleInput: [],
    bodyEditor: [
      '[role="dialog"] [aria-label*="撰写说明"]',
      '[role="dialog"] [aria-label*="Write a caption"]',
      '[role="dialog"] [role="textbox"][contenteditable="true"]',
      '[role="dialog"] textarea',
    ],
    loginUrlPatterns: ['/accounts/login', '/challenge'],
    loginFormSelectors: [
      'input[name="username"]',
      'form#loginForm',
    ],
    captchaSelectors: [
      'iframe[src*="captcha"]',
      '[class*="challenge"]',
    ],
    analytics: {
      postLink: 'a[href*="/p/"], a[href*="/reel/"]',
      profileHeader: 'header',
    },
  },

  youtube: {
    // 发布流程（Chrome DevTools 实测：顶栏「创建」→「上传视频」→ ytcp-uploads-file-picker input[name="Filedata"]）
    createButtonTexts: ['创建', 'Create'],
    uploadMenuItemSelectors: [
      'tp-yt-paper-item#text-item-0',
      'tp-yt-paper-item[test-id="upload-beta"]',
    ],
    uploadMenuTexts: ['上传视频', 'Upload videos'],
    videoFileInput: [
      'ytcp-uploads-file-picker input[type="file"]',
      'input[type="file"][name="Filedata"]',
      'ytcp-uploads-dialog input[type="file"]',
    ],
    imageFileInput: [
      'ytcp-uploads-file-picker input[type="file"]',
      'input[type="file"][name="Filedata"]',
    ],
    titleInput: [
      '#title-textarea #textbox[contenteditable="true"]',
      'ytcp-social-suggestions-textbox#title-textarea #textbox',
    ],
    bodyEditor: [
      '#description-textarea #textbox[contenteditable="true"]',
      'ytcp-social-suggestions-textbox#description-textarea #textbox',
    ],
    thumbnailFileInput: [
      'ytcp-video-thumbnail-with-info input[type="file"]',
      'input#file-loader[type="file"]',
    ],
    loginUrlPatterns: ['accounts.google.com'],
    loginFormSelectors: [
      'input[type="email"]',
      'input[type="password"]',
    ],
    captchaSelectors: [
      'iframe[src*="recaptcha"]',
      '#captchaimg',
    ],
    analytics: {
      videoRow: 'ytcp-video-row',
      videoTitle: '#video-title, a#video-title',
      videoDate: '.tablecell-date',
      videoVisibility: '.tablecell-visibility',
      videoViews: '.tablecell-views',
      videoComments: '.tablecell-comments',
      videoLikes: '.tablecell-likes',
    },
  },

  x: {
    // 发布流程（Chrome DevTools 实测：x.com/compose/post 对话框内 textarea[aria-label="What's happening?"] + input[type="file"]）
    videoFileInput: [
      '[role="dialog"] input[type="file"]',
      '[data-testid="fileInput"]',
      'input[type="file"][accept*="video"]',
      'input[type="file"]',
    ],
    imageFileInput: [
      '[role="dialog"] input[type="file"]',
      '[data-testid="fileInput"]',
      'input[type="file"][accept*="image"]',
      'input[type="file"]',
    ],
    titleInput: [],
    bodyEditor: [
      '[role="dialog"] textarea[aria-label*="What\'s happening"]',
      '[role="dialog"] textarea[placeholder*="What\'s happening"]',
      '[role="dialog"] textarea',
      '[data-testid="tweetTextarea_0"]',
      '[role="dialog"] [role="textbox"][contenteditable="true"]',
      '[role="textbox"][contenteditable="true"]',
    ],
    loginUrlPatterns: ['/i/flow/login', '/login'],
    loginFormSelectors: [
      'input[autocomplete="username"]',
      'input[name="text"]',
    ],
    captchaSelectors: [
      'iframe[src*="arkoselabs"]',
      'iframe[src*="captcha"]',
    ],
    analytics: {
      article: 'article',
      statusLink: 'a[href*="/status/"]',
      tweetText: '[data-testid="tweetText"]',
      metricGroup: '[role="group"]',
    },
  },

  bilibili: {
    // B站创作中心投稿页（支持弹窗 JSON 热更新）
    videoFileInput: [
      '.bcc-upload-wrapper input[type="file"]',
      '.upload-btn input[type="file"]',
      'input[type="file"][accept*="video"]',
      'input[type="file"][accept*=".mp4"]',
      'input[type="file"]',
    ],
    imageFileInput: [
      'input[type="file"][accept*="image"]',
      'input[type="file"]',
    ],
    titleInput: [
      '.video-title-content input.input-val',
      'input[placeholder*="请输入稿件标题"]',
      'input[placeholder*="标题"]',
    ],
    bodyEditor: [
      '.desc-text-content .ql-editor[contenteditable="true"]',
      '.archive-info-editor .ql-editor[contenteditable="true"]',
      '.ql-editor[contenteditable="true"]',
      'textarea[placeholder*="填写更全面的相关信息"]',
    ],
    tagInput: [
      '.tag-input-wrp input.input-val',
      'input[placeholder*="按回车键Enter创建标签"]',
      'input[placeholder*="创建标签"]',
    ],
    // B站视频封面弹窗（Chrome DevTools 实测）
    coverTriggerSelectors: [
      '.cover-empty-pill',
      '.cover-empty',
      '.cover-main .cover-change',
      '.cover-upload',
    ],
    coverTriggerTexts: ['添加封面', '更换封面', '修改封面'],
    coverModalSelectors: [
      '.bcc-dialog',
    ],
    coverFileInput: [
      '.bcc-dialog input[type="file"][accept*="image"]',
      '.cover-upload input[type="file"]',
      '.bcc-upload input[type="file"][accept*="image"]',
    ],
    // 封面弹窗的双比例（首页推荐 4:3 + 个人空间 16:9），类名取自 B站投稿页脚本
    coverDualRatio: {
      frameTitle: '.cover-editor-panel-canvas-title .text',
      input: '.cover-upload input[type="file"]',
      preview: '.cover-upload .upload-area',
      syncLabel: '.sync-checkbox-wrapper > span',
      syncChecked: '.sync-checkbox-wrapper .bcc-checkbox-checked',
    },
    coverConfirmTexts: ['完成', '确定', '确认'],
    loginUrlPatterns: ['passport.bilibili.com', '/login'],
    loginFormSelectors: [
      '.bili-mini-login-wrapper',
      '.login-scan-wp',
      'input[placeholder*="请输入账号"]',
    ],
    captchaSelectors: [
      '.geetest_panel',
      '.geetest_widget',
      'iframe[src*="geetest"]',
    ],
    analytics: {
      card: '.article-card',
      title: '.meta-title a.name, .meta-title a, .name',
      time: '.pubdate .date, .pubdate-ip, .meta-time',
      duration: '.duration, .cover-duration',
      statItem: '.meta-footer .view-stat, .meta-footer [title]',
    },
  },

  wechat: {
    // 微信公众号后台（Chrome DevTools 实测）
    videoFileInput: [
      'input[type="file"][accept*="video"]',
      'input[type="file"][accept*="image"]',
      'input[type="file"]',
    ],
    imageFileInput: [
      'input[type="file"][accept*="image"]',
      'input[type="file"]',
    ],
    titleInput: [
      '#title',
      'textarea[placeholder*="请在这里输入标题"]',
    ],
    bodyEditor: [
      '.edui-editor-iframeholder .ProseMirror[contenteditable="true"]',
      '#edui1_contentplaceholder + .ProseMirror[contenteditable="true"]',
      '.ProseMirror[contenteditable="true"]:not([placeholder*="标题"])',
      '.ProseMirror[contenteditable="true"]',
    ],
    digestInput: [
      '#js_description',
      'textarea[placeholder*="摘要"]',
    ],
    loginUrlPatterns: ['cgi-bin/loginpage'],
    loginFormSelectors: [
      '.login__type__container',
      'input[name="account"]',
      '.weui-desktop-account__login',
    ],
    captchaSelectors: [
      '.verify_code',
      'iframe[src*="captcha"]',
    ],
    analytics: {
      card: '.weui-desktop-mass__content',
      titleLink: 'a[href*="mp.weixin.qq.com/s"]',
      time: '.weui-desktop-mass__time',
      tooltipWrap: '.weui-desktop-tooltip__wrp',
      metricValue: '.weui-desktop-mass-media__data',
      metricLabel: '.weui-desktop-tooltip',
    },
  },
}

export async function getPlatformSelectors(platform) {
  return { ...(DEFAULT_PLATFORM_SELECTORS[platform] || DEFAULT_PLATFORM_SELECTORS.xhs) }
}
