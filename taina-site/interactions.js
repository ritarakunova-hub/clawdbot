(() => {
  const format = (value) => Math.round(value).toLocaleString('ru-RU');
  const controls = {
    people: document.getElementById('calc-people'),
    questions: document.getElementById('calc-questions'),
    minutes: document.getElementById('calc-minutes'),
    rate: document.getElementById('calc-rate')
  };
  const labels = {
    people: document.getElementById('calc-people-value'),
    questions: document.getElementById('calc-questions-value'),
    minutes: document.getElementById('calc-minutes-value'),
    rate: document.getElementById('calc-rate-value')
  };
  const hoursNode = document.getElementById('calc-hours');
  const moneyNode = document.getElementById('calc-money');
  const copyButton = document.getElementById('calc-copy');
  const copyStatus = document.getElementById('calc-copy-status');

  function getCalculation() {
    const people = Number(controls.people.value);
    const questions = Number(controls.questions.value);
    const minutes = Number(controls.minutes.value);
    const rate = Number(controls.rate.value);
    const hoursPerMonth = (people * questions * minutes * 21) / 60;
    const moneyPerMonth = hoursPerMonth * rate;
    return { people, questions, minutes, rate, hoursPerMonth, moneyPerMonth };
  }

  function renderCalculation() {
    const values = getCalculation();
    Object.entries(controls).forEach(([key, control]) => {
      labels[key].textContent = format(Number(control.value));
    });
    hoursNode.textContent = format(values.hours);
    moneyNode.textContent = format(values.cost);
    return values;
  }

  Object.values(controls).forEach((control) => {
    control.addEventListener('input', renderCalculation);
  });

  copyButton.addEventListener('click', async () => {
    const v = getCalculation();
    const text = [
      'TAINA — оценка стоимости времени на поиск информации',
      '',
      'Вводные: ' + v.people + ' сотрудников; ' + v.questions + ' вопросов в день на человека; ' + v.minutes + ' минут на ответ; ' + format(v.rate) + ' ₽ за час.',
      'Оценка времени: ' + format(v.hoursPerMonth) + ' часов в месяц.',
      'Оценка стоимости этого времени: ' + format(v.moneyPerMonth) + ' ₽ в месяц.',
      '',
      'Модель: 21 рабочий день. Это сценарная оценка текущих затрат времени, не прогноз экономии или окупаемости AI.'
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      copyStatus.textContent = 'Расчёт скопирован.';
    } catch (error) {
      copyStatus.textContent = 'Автокопирование недоступно в этом браузере. Выделите значения и скопируйте вручную.';
    }
  });

  const demoContent = [
    {
      question: 'Что происходит на AI-разборе?',
      answer: 'Мы выбираем один повторяющийся процесс, разбираем его участников, этапы и источники информации. После встречи вы получаете краткое письменное резюме, основные узкие места и до трёх рекомендаций.'
    },
    {
      question: 'Что если ответа нет в базе?',
      answer: 'Система должна честно сообщить, что подтверждённой информации не найдено, и передать вопрос человеку. Придумывать ответ нельзя.'
    },
    {
      question: 'Что происходит после консультации?',
      answer: 'Вы получаете итог по одному процессу и рекомендации. Разработка или внедрение не входят в консультацию: сначала оцениваем, нужны ли они вообще.'
    }
  ];
  const questionNode = document.getElementById('demo-question');
  const answerNode = document.getElementById('demo-answer');
  document.querySelectorAll('[data-demo]').forEach((button) => {
    button.addEventListener('click', () => {
      const index = Number(button.dataset.demo);
      const item = demoContent[index];
      if (!item) return;
      questionNode.textContent = item.question;
      answerNode.textContent = item.answer;
      document.querySelectorAll('[data-demo]').forEach((choice) => {
        choice.setAttribute('aria-pressed', String(choice === button));
      });
    });
  });
  renderCalculation();
})();
