import type { Language } from '../types/schema';

export type ModuleKey =
  | 'dashboard'
  | 'reports'
  | 'school'
  | 'personnel'
  | 'students'
  | 'idcards'
  | 'classes'
  | 'timetable'
  | 'attendance'
  | 'exams'
  | 'finance'
  | 'inventory'
  | 'library'
  | 'textbooks'
  | 'plans'
  | 'correspondence'
  | 'lessons'
  | 'security'
  | 'backup'
  | 'about';

export interface TranslationBundle {
  appName: string;
  appSubtitle: string;
  offlineBadge: string;
  onlineBadge: string;
  installApp: string;
  installOnIOS: string;
  close: string;
  searchPlaceholder: string;
  activeYear: string;
  all: string;
  add: string;
  edit: string;
  delete: string;
  save: string;
  cancel: string;
  view: string;
  print: string;
  exportPdf: string;
  exportExcel: string;
  exportCsv: string;
  exportActions: string;
  confirmDelete: string;
  noRecords: string;
  loading: string;
  actions: string;
  status: string;
  notes: string;
  date: string;
  code: string;
  name: string;
  total: string;
  currency: string;
  lockScreen: string;
  unlock: string;
  username: string;
  password: string;
  signIn: string;
  invalidCredentials: string;
  back: string;
  menu: string;
  today: string;
  days: string[];
  navGroups: {
    overview: string;
    academic: string;
    operations: string;
    administration: string;
  };
  modules: Record<ModuleKey, string>;
  dashboard: {
    welcomeTitle: string;
    totalStudents: string;
    totalPersonnel: string;
    activeClasses: string;
    netBalance: string;
    todayAttendance: string;
    libraryLoans: string;
    recentActivity: string;
    quickActions: string;
    pendingTasks: string;
    financeOverview: string;
    totalIncome: string;
    totalExpenses: string;
  };
  common: {
    firstName: string;
    fatherName: string;
    grandfatherName: string;
    gender: string;
    male: string;
    female: string;
    phone: string;
    address: string;
    province: string;
    district: string;
    village: string;
    tazkiraType: string;
    tazkiraNumber: string;
    electronic: string;
    paper: string;
    active: string;
    inactive: string;
    details: string;
    createSuccess: string;
    requiredError: string;
    resetDemo: string;
  };
}

export const TRANSLATIONS: Record<Language, TranslationBundle> = {
  ps: {
    appName: 'مکتب پلس',
    appSubtitle: 'د ښوونځي او مدرسې آفلاین مديريتي سيستم',
    offlineBadge: 'آفلاین حالت — محلي ډیټابیس',
    onlineBadge: 'آفلاین چمتو',
    installApp: 'اپلیکېشن نصبول',
    installOnIOS: 'په iOS نصبول',
    close: 'بندول',
    searchPlaceholder: 'لټون...',
    activeYear: 'تعلیمي کال',
    all: 'ټول',
    add: 'نوی ثبت',
    edit: 'سمون',
    delete: 'حذف',
    save: 'ثبتول',
    cancel: 'لغوه',
    view: 'کتل',
    print: 'چاپ',
    exportPdf: 'PDF',
    exportExcel: 'Excel',
    exportCsv: 'CSV صادرول',
    exportActions: 'چاپ او صدور',
    confirmDelete: 'آیا ډاډه یاست چې دا ریکارډ حذف کړئ؟',
    noRecords: 'هیڅ ریکارډ ونه موندل شو.',
    loading: 'معلومات لوستل کیږي...',
    actions: 'عملیات',
    status: 'حالت',
    notes: 'ملاحظات',
    date: 'نېټه',
    code: 'کوډ',
    name: 'نوم',
    total: 'مجموعه',
    currency: 'افغانۍ',
    lockScreen: 'قلف کول',
    unlock: 'خلاصول',
    username: 'کارن نوم',
    password: 'پټنوم',
    signIn: 'ننوتل',
    invalidCredentials: 'کارن نوم یا پټنوم ناسم دی.',
    back: 'شاتګ',
    menu: 'مینو',
    today: 'نن',
    days: ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه'],
    navGroups: {
      overview: 'عمومي کتنه',
      academic: 'علمي او تدريسي چارې',
      operations: 'مالي، ډیپو او کتابتون',
      administration: 'اداري، امنیت او بیک اپ',
    },
    modules: {
      dashboard: 'اصلي ډشبورډ',
      reports: 'راپورونه او احصایه',
      school: 'ښوونځی او سیسټم',
      personnel: 'کارکوونکي او استادان',
      students: 'شاګردان او شمولیت',
      idcards: 'د هویت کارتونه (ID Card)',
      classes: 'ټولګي او مضامین',
      timetable: 'درسي مهالویش',
      attendance: 'حاضري او قوانین',
      exams: 'ازموینې او نمرې',
      finance: 'مالي او حسابداري',
      inventory: 'ګدام او اجناس',
      library: 'عمومي کتابتون',
      textbooks: 'درسي کتابونه او قرطاسیه',
      plans: 'پلانونه او دندې',
      correspondence: 'صادره او وارده مکتوبونه',
      lessons: 'درسي پلان او پوښتنې',
      security: 'کاروونکي او امنیت',
      backup: 'بیک اپ او ضمایم',
      about: 'د سيستم په اړه معلومات',
    },
    dashboard: {
      welcomeTitle: 'د ښوونځي او مدرسې مرکزي اداره',
      totalStudents: 'ټول شاګردان',
      totalPersonnel: 'ټول کارکوونکي',
      activeClasses: 'فعال ټولګي',
      netBalance: 'خالص مالي بیلانس',
      todayAttendance: 'نننۍ حاضري',
      libraryLoans: 'مستعار کتابونه',
      recentActivity: 'وروستي فعالیتونه',
      quickActions: 'چټک عملیات',
      pendingTasks: 'پاتې دندې',
      financeOverview: 'مالي لنډیز',
      totalIncome: 'ټول عایدات',
      totalExpenses: 'ټول لګښتونه',
    },
    common: {
      firstName: 'نوم',
      fatherName: 'د پلار نوم',
      grandfatherName: 'د نیکه نوم',
      gender: 'جنس',
      male: 'نارینه',
      female: 'ښځینه',
      phone: 'تلیفون',
      address: 'پته',
      province: 'ولایت',
      district: 'ولسوالۍ / ناحیه',
      village: 'کلی / ګذر',
      tazkiraType: 'تذکرې ډول',
      tazkiraNumber: 'تذکرې شمېره',
      electronic: 'برېښنايي',
      paper: 'کاغذي',
      active: 'فعال',
      inactive: 'غیرفعال',
      details: 'جزئیات',
      createSuccess: 'په بریالیتوب ثبت شو',
      requiredError: 'مهرباني وکړئ اړین معلومات ډک کړئ',
      resetDemo: 'لومړني ډیټا ته راګرځول',
    },
  },
  fa: {
    appName: 'مکتب پلس',
    appSubtitle: 'سیستم مدیریتی آفلاین مکتب و مدرسه',
    offlineBadge: 'حالت آفلاین — دیتابیس محلی',
    onlineBadge: 'آماده آفلاین',
    installApp: 'نصب برنامه',
    installOnIOS: 'نصب در iOS',
    close: 'بستن',
    searchPlaceholder: 'جستجو...',
    activeYear: 'سال تعلیمی',
    all: 'همه',
    add: 'ثبت جدید',
    edit: 'ویرایش',
    delete: 'حذف',
    save: 'ذخیره',
    cancel: 'انصراف',
    view: 'مشاهده',
    print: 'چاپ',
    exportPdf: 'PDF',
    exportExcel: 'Excel',
    exportCsv: 'خروجی CSV',
    exportActions: 'چاپ و صدور',
    confirmDelete: 'آیا مطمئن هستید که این ریکارد حذف شود؟',
    noRecords: 'هیچ ریکاردی یافت نشد.',
    loading: 'در حال بارگذاری اطلاعات...',
    actions: 'عملیات',
    status: 'وضعیت',
    notes: 'ملاحظات',
    date: 'تاریخ',
    code: 'کد',
    name: 'نام',
    total: 'مجموع',
    currency: 'افغانی',
    lockScreen: 'قفل صفحه',
    unlock: 'باز کردن',
    username: 'نام کاربری',
    password: 'رمز عبور',
    signIn: 'ورود',
    invalidCredentials: 'نام کاربری یا رمز عبور اشتباه است.',
    back: 'بازگشت',
    menu: 'منو',
    today: 'امروز',
    days: ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه'],
    navGroups: {
      overview: 'نمای کلی',
      academic: 'امور علمی و تدریسی',
      operations: 'مالی، تحویلخانه و کتابخانه',
      administration: 'اداری، امنیت و بکاپ',
    },
    modules: {
      dashboard: 'داشبورد اصلی',
      reports: 'گزارش‌ها و احصائیه',
      school: 'مکتب و سیستم',
      personnel: 'پرسونل و اساتید',
      students: 'شاگردان و شمولیت',
      idcards: 'کارت‌های هویت (ID Card)',
      classes: 'صنوف و مضامین',
      timetable: 'تقسیم اوقات درسی',
      attendance: 'حاضری و قوانین',
      exams: 'امتحانات و نمرات',
      finance: 'مالی و حسابداری',
      inventory: 'تحویلخانه و اجناس',
      library: 'کتابخانه عمومی',
      textbooks: 'کتب درسی و قرطاسیه',
      plans: 'پلان‌ها و وظایف',
      correspondence: 'مکتوب‌های صادره و وارده',
      lessons: 'پلان درسی و سوالات',
      security: 'کاربران و امنیت',
      backup: 'بکاپ و ضمایم',
      about: 'معلومات درباره سیستم',
    },
    dashboard: {
      welcomeTitle: 'اداره مرکزی مکتب و مدرسه',
      totalStudents: 'کل شاگردان',
      totalPersonnel: 'کل پرسونل',
      activeClasses: 'صنوف فعال',
      netBalance: 'بیلانس خالص مالی',
      todayAttendance: 'حاضری امروز',
      libraryLoans: 'کتب امانت داده‌شده',
      recentActivity: 'فعالیت‌های اخیر',
      quickActions: 'عملیات سریع',
      pendingTasks: 'وظایف باقی‌مانده',
      financeOverview: 'خلاصه مالی',
      totalIncome: 'کل عواید',
      totalExpenses: 'کل مصارف',
    },
    common: {
      firstName: 'نام',
      fatherName: 'نام پدر',
      grandfatherName: 'نام پدرکلان',
      gender: 'جنسیت',
      male: 'مرد / پسر',
      female: 'زن / دختر',
      phone: 'تلفن',
      address: 'آدرس',
      province: 'ولایت',
      district: 'ولسوالی / ناحیه',
      village: 'قریه / گذر',
      tazkiraType: 'نوع تذکره',
      tazkiraNumber: 'شماره تذکره',
      electronic: 'الکترونیکی',
      paper: 'کاغذی',
      active: 'فعال',
      inactive: 'غیرفعال',
      details: 'جزئیات',
      createSuccess: 'با موفقیت ثبت شد',
      requiredError: 'لطفاً فیلدهای ضروری را تکمیل کنید',
      resetDemo: 'بازگشت به داده‌های اولیه',
    },
  },
  en: {
    appName: 'MaktabPlus',
    appSubtitle: 'Offline School & Madrasa Management',
    offlineBadge: 'Offline Mode — Local Database',
    onlineBadge: 'Offline Ready',
    installApp: 'Install App',
    installOnIOS: 'Install on iOS',
    close: 'Close',
    searchPlaceholder: 'Search...',
    activeYear: 'Academic Year',
    all: 'All',
    add: 'Add New',
    edit: 'Edit',
    delete: 'Delete',
    save: 'Save',
    cancel: 'Cancel',
    view: 'View',
    print: 'Print',
    exportPdf: 'PDF',
    exportExcel: 'Excel',
    exportCsv: 'Export CSV',
    exportActions: 'Print and export',
    confirmDelete: 'Are you sure you want to delete this record?',
    noRecords: 'No records found.',
    loading: 'Loading local database...',
    actions: 'Actions',
    status: 'Status',
    notes: 'Notes',
    date: 'Date',
    code: 'Code',
    name: 'Name',
    total: 'Total',
    currency: 'AFN',
    lockScreen: 'Lock',
    unlock: 'Unlock',
    username: 'Username',
    password: 'Password',
    signIn: 'Sign In',
    invalidCredentials: 'Invalid username or password.',
    back: 'Back',
    menu: 'Menu',
    today: 'Today',
    days: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'],
    navGroups: {
      overview: 'Overview',
      academic: 'Academic Affairs',
      operations: 'Finance, Inventory & Library',
      administration: 'Admin, Security & Backup',
    },
    modules: {
      dashboard: 'Dashboard',
      reports: 'Reports & Statistics',
      school: 'School & System',
      personnel: 'Personnel & Staff',
      students: 'Students & Enrollment',
      idcards: 'Student ID Cards',
      classes: 'Classes & Subjects',
      timetable: 'Timetable',
      attendance: 'Attendance',
      exams: 'Exams & Grades',
      finance: 'Finance',
      inventory: 'Inventory',
      library: 'General Library',
      textbooks: 'Textbooks & Stationery',
      plans: 'Plans & Tasks',
      correspondence: 'Letters & Documents',
      lessons: 'Lesson Plans & Questions',
      security: 'Users & Security',
      backup: 'Backup & Attachments',
      about: 'About System',
    },
    dashboard: {
      welcomeTitle: 'School & Madrasa Central Office',
      totalStudents: 'Total Students',
      totalPersonnel: 'Total Personnel',
      activeClasses: 'Active Class Sections',
      netBalance: 'Net Balance',
      todayAttendance: 'Recorded Attendance',
      libraryLoans: 'Active Book Loans',
      recentActivity: 'Recent Activity',
      quickActions: 'Quick Actions',
      pendingTasks: 'Pending Tasks',
      financeOverview: 'Finance Overview',
      totalIncome: 'Total Income',
      totalExpenses: 'Total Expenses',
    },
    common: {
      firstName: 'First Name',
      fatherName: 'Father Name',
      grandfatherName: 'Grandfather Name',
      gender: 'Gender',
      male: 'Male',
      female: 'Female',
      phone: 'Phone',
      address: 'Address',
      province: 'Province',
      district: 'District',
      village: 'Village',
      tazkiraType: 'Tazkira Type',
      tazkiraNumber: 'Tazkira No.',
      electronic: 'Electronic',
      paper: 'Paper',
      active: 'Active',
      inactive: 'Inactive',
      details: 'Details',
      createSuccess: 'Saved successfully',
      requiredError: 'Please fill in all required fields',
      resetDemo: 'Reset Sample Data',
    },
  },
};
