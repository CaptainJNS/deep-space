import type { Strings } from './en';

const ru: Strings = {
  _name: 'Русский',
  _locale: 'ru',
  title: 'Deep Space',
  tagline: 'Лети куда угодно. Здесь всё достижимо.',

  'start.continue': 'Продолжить', 'start.new': 'Новая игра', 'start.load': 'Загрузить код', 'start.fullscreen': 'Полный экран', 'start.loading': 'Готовим вселенную',
  'start.lastSave': 'Последний полёт: {date}, {place}', 'start.mouse': 'Лучше всего с мышью и в наушниках.',
  'start.newConfirm': 'Начать заново? Текущий прогресс будет заменён: {visited}, {time} полёта.', 'start.newYes': 'Начать заново', 'cancel': 'Отмена', 'close': 'Закрыть', 'back': 'Назад', 'ok': 'Хорошо',

  'prompt.click': 'Щёлкните, чтобы продолжить',

  'hud.speed': 'Скорость', 'hud.limit': 'Предел', 'hud.target': 'Цель', 'hud.distance': 'Расстояние', 'hud.altitude': 'Высота', 'hud.eta': 'Варп {time}', 'hud.saved': 'Сохранено',
  'hud.intergalactic': 'Межгалактическое пространство', 'hud.interstellar': 'Межзвёздное пространство', 'hud.near': 'Рядом: {name}',
  'state.cruise': 'Полёт', 'state.warp': 'Варп', 'state.orbit': 'Орбита', 'state.tunnel': 'Проход через червоточину', 'state.approach': 'Выход на орбиту', 'state.halt': 'Остановка', 'state.autopilot': 'Автопилот, точка {n} из {total}', 'state.boost': 'Ускорение',
  'hint.cruise': 'Мышь: осмотреться · W: тяга, корабль поворачивает по взгляду · S: тормоз · F или левая кнопка: захват цели · Пробел: варп · O: орбита · M: карта · R: маршруты',
  'hint.target': 'Удерживайте пробел для варпа · O: орбита · правая кнопка: сбросить цель',
  'hint.orbit': 'Мышь: осмотреться · Колесо или ↑ ↓: высота · Q E: наклон · W A S D: сойти с орбиты',
  'hint.warp': 'Отпустите пробел, чтобы выйти из варпа', 'hint.auto': 'G: выключить автопилот · W A S D: взять управление',
  'hint.route': 'G: автопилот по маршруту',

  'alert.warning': 'Впереди граница сближения', 'alert.intercept': 'Компьютер удерживает корабль', 'alert.lockout': 'Ближе подойти нельзя', 'alert.distance': '{d} до границы',

  'msg.noTarget': 'Наведитесь на объект и нажмите F или левую кнопку мыши', 'msg.noOrbit': 'Здесь не вокруг чего вращаться. Сначала выберите цель', 'msg.arrived': 'Прибытие: {name}', 'msg.targetSet': 'Цель: {name}', 'msg.targetOff': 'Цель сброшена',
  'msg.warpNeedsTarget': 'Для варпа нужна цель: наведитесь и нажмите F или левую кнопку мыши', 'msg.noRoute': 'Маршрута пока нет. Нажмите R, чтобы его построить', 'msg.autoOn': 'Автопилот включён', 'msg.autoOff': 'Автопилот выключен. Маршрут сохранён', 'msg.routeDone': 'Маршрут пройден',
  'msg.discovered': 'Находка: {name}', 'msg.discoveredHint': 'Добавлено в журнал и на карту', 'msg.newGalaxy': 'Входим в галактику: {name}', 'msg.noFullscreen': 'Браузер не разрешил полный экран. Игра продолжается в окне',
  'msg.saveFailed': 'Не удалось сохранить прогресс в этом браузере. Скопируйте код сохранения, чтобы не потерять его', 'msg.copyCode': 'Скопировать код', 'msg.otherTab': 'Игра открыта в другой вкладке. Прогресс сохраняет только она',
  'msg.wormhole': 'Проходим насквозь', 'msg.relocated': 'Этого места больше нет. Корабль перенесён к ближайшему подходящему объекту', 'msg.loaded': 'Сохранение загружено', 'msg.undo': 'Отменить', 'msg.undone': 'Прежний прогресс восстановлен', 'msg.copied': 'Скопировано', 'msg.copyFail': 'Выделите код и скопируйте его с клавиатуры',
  'msg.uiHidden': 'H вернёт интерфейс', 'msg.category': 'Новая категория поиска: {name}',
  'msg.photoTunnel': 'В червоточине фото-режим не работает', 'msg.photoSaved': 'Сохранено: {name}', 'msg.photoFailed': 'Не удалось сохранить снимок', 'msg.preset': 'Графика: {name}', 'msg.targetReached': 'Вы уже здесь',

  'menu.title': 'Пауза', 'menu.resume': 'Продолжить', 'menu.saves': 'Сохранения', 'menu.graphics': 'Графика', 'menu.sound': 'Звук', 'menu.controls': 'Управление', 'menu.language': 'Язык', 'menu.journal': 'Журнал', 'menu.exitFull': 'Выйти из полного экрана', 'menu.quit': 'Стартовый экран',
  'save.title': 'Сохранения', 'save.now': 'Сохранить сейчас', 'save.auto': 'Прогресс сохраняется в этом браузере каждую минуту.', 'save.code': 'Код сохранения', 'save.codeAbout': 'Весь прогресс в виде текста. Вставьте его на другом компьютере и продолжайте там.', 'save.short': 'Код места', 'save.shortAbout': 'Только это место, чтобы поделиться видом. Его загрузка не меняет прогресс.',
  'save.copy': 'Копировать', 'save.file': 'Сохранить в файл', 'save.openFile': 'Открыть файл', 'save.load': 'Загрузить код', 'save.paste': 'Вставьте код сюда', 'save.check': 'Проверить', 'save.undo': 'Отменить последнюю загрузку', 'save.length': 'Символов: {n}',
  'save.found': 'Найдено сохранение', 'save.foundShort': 'Найдено место', 'save.date': 'Дата', 'save.place': 'Место', 'save.discoveries': 'Находки', 'save.visited': 'Посещено', 'save.playTime': 'Время полёта',
  'save.confirm': 'Загрузить? Текущий прогресс будет сохранён в резерве, загрузку можно отменить.', 'save.confirmShort': 'Перенести корабль туда? Прогресс не изменится.', 'save.yes': 'Загрузить', 'save.yesShort': 'Перейти',
  'err.empty': 'Сначала вставьте код сохранения.', 'err.prefix': 'Это не код Deep Space. Код начинается с DS1-.', 'err.version': 'Этот код создан в более новой версии игры.', 'err.chars': 'В коде есть лишние символы. Скопируйте его целиком ещё раз.',
  'err.tooLarge': 'Код слишком большой для сохранения.', 'err.checksum': 'Код повреждён или скопирован не полностью. Скопируйте его целиком ещё раз.', 'err.corrupt': 'Код повреждён, прочитать его не удалось.', 'err.world': 'Это сохранение из другой вселенной.', 'err.unchanged': 'Текущий прогресс не изменился.',

  'gfx.preset': 'Качество', 'gfx.auto': 'Подбирать автоматически', 'gfx.low': 'Низкое', 'gfx.medium': 'Среднее', 'gfx.high': 'Высокое', 'gfx.ultra': 'Ультра', 'gfx.dynamic': 'Динамическое разрешение', 'gfx.bloom': 'Свечение', 'gfx.fps': 'Показывать частоту кадров', 'gfx.grain': 'Зернистость', 'gfx.applying': 'Применяем',
  'snd.music': 'Музыка', 'snd.effects': 'Корабль и сигналы', 'ctl.sensitivity': 'Чувствительность мыши', 'ctl.invert': 'Инвертировать вертикаль',

  'keys.mouse': 'Мышь', 'keys.mouseDo': 'осмотр вокруг корабля', 'keys.ws': 'W / S', 'keys.wsDo': 'тяга с поворотом по взгляду / тормоз', 'keys.ad': 'A / D', 'keys.adDo': 'смещение вбок', 'keys.qe': 'Q / E', 'keys.qeDo': 'крен', 'keys.wheel': 'Колесо или ↑ / ↓', 'keys.wheelDo': 'предел скорости; высота на орбите; масштаб карты',
  'keys.shift': 'Shift', 'keys.shiftDo': 'ускорение', 'keys.space': 'Пробел (держать)', 'keys.spaceDo': 'варп к цели', 'keys.f': 'F или левая кнопка мыши', 'keys.fDo': 'захват цели', 'keys.rmb': 'Правая кнопка мыши', 'keys.rmbDo': 'сбросить захват', 'keys.o': 'O', 'keys.oDo': 'удерживать орбиту', 'keys.g': 'G', 'keys.gDo': 'автопилот по маршруту', 'keys.m': 'M', 'keys.mDo': '3D-карта',
  'keys.r': 'R', 'keys.rDo': 'поиск маршрутов', 'keys.j': 'J', 'keys.jDo': 'журнал', 'keys.c': 'C', 'keys.cDo': 'фото-режим', 'keys.v': 'V', 'keys.vDo': 'показать или скрыть корабль в фото-режиме', 'keys.h': 'H', 'keys.hDo': 'чистый экран', 'keys.enter': 'Enter', 'keys.enterDo': 'полный экран', 'keys.esc': 'Esc', 'keys.escDo': 'выйти из полного экрана, отпустить курсор', 'keys.p': 'P', 'keys.pDo': 'меню',

  'photo.keys': 'Мышь: вращение вокруг корабля · Колесо или ↑ ↓: расстояние · Q E: наклон · V: корабль · Пробел: сохранить снимок · H: скрыть строку · C: вернуться в полёт',
  'photo.tip': 'Снимки попадают в папку загрузок браузера. Чтобы они появлялись на рабочем столе, один раз выберите его папкой загрузок в настройках браузера.', 'photo.title': 'Фото-режим',
  'menu.ship': 'Корабль', 'menu.clean': 'Чистый экран', 'ship.title': 'Модель корабля', 'ship.about': 'Модели отличаются только видом. Летают они одинаково.',
  'ship.explorer': 'Исследователь', 'ship.streamlined': 'Обтекаемый', 'ship.industrial': 'Индустриальный', 'ship.fighter': 'Истребитель',
  'ship.explorerAbout': 'Модули, радиаторы и антенны на ферме, крупные двигатели.', 'ship.streamlinedAbout': 'Гладкий корпус, плавные линии и светящиеся швы.', 'ship.industrialAbout': 'Потёртый рабочий корпус с открытыми трубами, баками и балками.', 'ship.fighterAbout': 'Узкий хищный силуэт и стреловидные крылья.',

  'map.title': 'Карта', 'map.scale.system': 'Система', 'map.scale.local': '1000 световых лет', 'map.scale.galaxy': 'Галактика', 'map.scale.universe': 'Соседние галактики', 'map.setTarget': 'Сделать целью', 'map.addStop': 'Добавить в маршрут', 'map.you': 'Вы здесь', 'map.visited': 'Посещено', 'map.filters': 'Показывать', 'map.hint': 'Тяните, чтобы вращать · Колесо или ↑ ↓: масштаб · Щёлкните объект, чтобы выбрать', 'map.fromHere': '{d} отсюда', 'map.warp': 'варп {t}',
  'filter.stars': 'Звёзды', 'filter.compact': 'Чёрные дыры и пульсары', 'filter.planets': 'Планеты', 'filter.deep': 'Туманности и скопления', 'filter.galaxies': 'Галактики', 'filter.finds': 'Находки',

  'route.title': 'Маршруты', 'route.what': 'Что искать', 'route.skip': 'Без посещённых', 'route.nearest': 'Ближайший объект', 'route.short': 'Короткий тур', 'route.long': 'Длинный тур', 'route.use': 'Выбрать', 'route.mine': 'Ваш маршрут', 'route.empty': 'Выберите, что искать, или добавьте точки с карты.', 'route.start': 'Включить автопилот', 'route.stop': 'Выключить автопилот', 'route.clear': 'Очистить', 'route.none': 'В пределах досягаемости ничего не нашлось.', 'route.noneFinds': 'Таких находок у вас пока нет.', 'route.up': 'Выше', 'route.down': 'Ниже', 'route.remove': 'Убрать', 'route.total': '{d}, около {t} на варпе', 'route.current': 'Следующая точка', 'route.follow': 'Летите по меткам сами или нажмите G для автопилота.', 'route.full': 'В маршруте может быть до 10 точек',

  'journal.title': 'Журнал', 'journal.finds': 'Находки', 'journal.visited': 'Посещённые', 'journal.emptyFinds': 'Пока пусто. Редкие вещи существуют, но ни один прибор на них не укажет.', 'journal.emptyVisited': 'Здесь появятся места, где вы побывали.', 'journal.leads': 'Ведёт сюда: {place}', 'journal.at': '{place}', 'journal.filter': 'Поиск по названию или типу',

  'units.kms': 'км/с', 'units.km': 'км', 'units.mkm': 'млн км', 'units.bkm': 'млрд км', 'units.ly': 'св. лет', 'units.kly': 'тыс. св. лет', 'units.mly': 'млн св. лет', 'units.bly': 'млрд св. лет', 'units.lys': 'св. лет/с', 'units.klys': 'тыс. св. лет/с', 'units.mlys': 'млн св. лет/с', 'units.c': 'c', 'units.s': '{n} с', 'units.min': '{n} мин', 'units.hmin': '{h} ч {m} мин',
  'count.objects': 'посещено объектов: {n}',

  'type.any': 'Всего понемногу', 'type.ringed': 'Планета с кольцами', 'type.redDwarf': 'Красный карлик', 'type.sunlike': 'Звезда типа Солнца', 'type.blueStar': 'Горячая голубая звезда', 'type.redGiant': 'Красный гигант', 'type.supergiant': 'Сверхгигант', 'type.whiteDwarf': 'Белый карлик', 'type.neutron': 'Нейтронная звезда', 'type.pulsar': 'Пульсар', 'type.blackHole': 'Чёрная дыра', 'type.blackHoleDisk': 'Чёрная дыра с диском', 'type.blackHoleBare': 'Чёрная дыра без диска', 'type.superHole': 'Сверхмассивная чёрная дыра с диском', 'type.quasar': 'Квазар',
  'type.rocky': 'Каменистая планета', 'type.desert': 'Пустынная планета', 'type.earthlike': 'Живой мир', 'type.ocean': 'Океаническая планета', 'type.ice': 'Ледяная планета', 'type.lava': 'Лавовая планета', 'type.gasGiant': 'Газовый гигант', 'type.iceGiant': 'Ледяной гигант', 'type.moon': 'Спутник', 'type.belt': 'Пояс астероидов', 'type.comet': 'Комета',
  'type.nebula': 'Туманность', 'type.planetaryNebula': 'Планетарная туманность', 'type.remnant': 'Остаток сверхновой', 'type.cluster': 'Звёздное скопление', 'type.globular': 'Шаровое скопление', 'type.galaxy': 'Галактика',
  'type.dyson': 'Сфера Дайсона', 'type.swarm': 'Рой Дайсона', 'type.ringworld': 'Мир-кольцо', 'type.engine': 'Звёздный двигатель', 'type.station': 'Покинутая станция', 'type.gate': 'Кольцевые врата', 'type.wormhole': 'Червоточина',

  'about.dyson': 'Оболочка вокруг целой звезды. Кому-то понадобился весь её свет. Несколько панелей ещё светятся.', 'about.swarm': 'Сотни коллекторов кружат вокруг звезды в строгом порядке, хотя энергия давно никому не нужна.', 'about.ringworld': 'Лента суши и морей, обёрнутая вокруг солнца. Над ней плывут заслоны, которые создают ночь.', 'about.engine': 'Половина зеркала и струя плазмы. Саму звезду медленно куда-то ведут.', 'about.station': 'Размером с луну и совершенно безмолвна. Шахта на полюсе открыта.', 'about.gate': 'Кольцо в тысячи километров с плёнкой света внутри. В раме пустой кусок неба.', 'about.wormhole': 'Сфера, полная чужих звёзд. Проход работает в обе стороны.',

  'obj.sol': 'Солнце', 'obj.mercury': 'Меркурий', 'obj.venus': 'Венера', 'obj.earth': 'Земля', 'obj.moon': 'Луна', 'obj.mars': 'Марс', 'obj.phobos': 'Фобос', 'obj.deimos': 'Деймос', 'obj.jupiter': 'Юпитер', 'obj.io': 'Ио', 'obj.europa': 'Европа', 'obj.ganymede': 'Ганимед', 'obj.callisto': 'Каллисто', 'obj.saturn': 'Сатурн', 'obj.mimas': 'Мимас', 'obj.enceladus': 'Энцелад', 'obj.titan': 'Титан', 'obj.iapetus': 'Япет', 'obj.uranus': 'Уран', 'obj.miranda': 'Миранда', 'obj.titania': 'Титания', 'obj.neptune': 'Нептун', 'obj.triton': 'Тритон', 'obj.pluto': 'Плутон', 'obj.charon': 'Харон', 'obj.asteroidBelt': 'Пояс астероидов', 'obj.kuiperBelt': 'Пояс Койпера', 'obj.halley': 'Комета Галлея',
  'obj.proxima': 'Проксима Центавра', 'obj.alphaCen': 'Альфа Центавра A', 'obj.alphaCenB': 'Альфа Центавра B', 'obj.barnard': 'Звезда Барнарда', 'obj.sirius': 'Сириус', 'obj.siriusB': 'Сириус B', 'obj.epsEri': 'Эпсилон Эридана', 'obj.trappist1': 'TRAPPIST-1', 'obj.vega': 'Вега', 'obj.arcturus': 'Арктур', 'obj.aldebaran': 'Альдебаран', 'obj.betelgeuse': 'Бетельгейзе', 'obj.rigel': 'Ригель', 'obj.antares': 'Антарес', 'obj.deneb': 'Денеб', 'obj.etaCar': 'Эта Киля', 'obj.crabPulsar': 'Пульсар в Крабовидной туманности', 'obj.velaPulsar': 'Пульсар в Парусах', 'obj.rxj1856': 'RX J1856.5−3754', 'obj.cygX1': 'Лебедь X-1', 'obj.cygX1star': 'HDE 226868', 'obj.gaiaBH1': 'Gaia BH1', 'obj.gaiaBH1star': 'Спутник Gaia BH1', 'obj.sgrA': 'Стрелец A*',
  'obj.orionNebula': 'Туманность Ориона', 'obj.crabNebula': 'Крабовидная туманность', 'obj.horsehead': 'Туманность Конская Голова', 'obj.eagleNebula': 'Туманность Орёл', 'obj.carinaNebula': 'Туманность Киля', 'obj.ringNebula': 'Туманность Кольцо', 'obj.helixNebula': 'Туманность Улитка', 'obj.veilNebula': 'Туманность Вуаль', 'obj.casA': 'Кассиопея A', 'obj.pleiades': 'Плеяды', 'obj.omegaCen': 'Омега Центавра', 'obj.m13': 'Скопление Геркулеса',
  'obj.milkyWay': 'Млечный Путь', 'obj.andromeda': 'Галактика Андромеды', 'obj.triangulum': 'Галактика Треугольника', 'obj.lmc': 'Большое Магелланово Облако', 'obj.smc': 'Малое Магелланово Облако', 'obj.m87': 'Мессье 87', 'obj.whirlpool': 'Галактика Водоворот', 'obj.sombrero': 'Галактика Сомбреро', 'obj.centaurusA': 'Центавр A', 'obj.pinwheel': 'Галактика Вертушка', 'obj.quasar3c273': '3C 273',
};
export default ru;
