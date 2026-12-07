import {
  ArrowRightOutlined,
  FundOutlined,
  ShoppingOutlined,
  TagsOutlined,
} from '@ant-design/icons';

const suggestions = [
  {
    category: '商品运营',
    title: '清理滞销库存',
    question: '找出滞销商品，给我一套 7 天清库存方案',
    icon: <ShoppingOutlined />,
    tone: 'blue',
  },
  {
    category: '经营诊断',
    title: '定位利润下滑',
    question: '店铺利润下滑，应该优先排查哪些指标？',
    icon: <FundOutlined />,
    tone: 'violet',
  },
  {
    category: '营销策划',
    title: '制定大促策略',
    question: '大促前如何制定商品分层与优惠券策略？',
    icon: <TagsOutlined />,
    tone: 'orange',
  },
];

interface WelcomeProps {
  disabled: boolean;
  onSelect: (question: string) => void;
}

export function Welcome({ disabled, onSelect }: WelcomeProps) {
  return (
    <section className="welcome-page" aria-labelledby="welcome-title">
      <div className="welcome-mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="welcome-eyebrow">MERCHANT COPILOT</div>
      <h1 id="welcome-title">今天想先解决哪个经营问题？</h1>
      <p className="welcome-description">从问题定位到行动方案，帮你把店铺数据变成清晰的下一步。</p>
      <div className="suggestion-grid">
        {suggestions.map((suggestion) => (
          <button
            type="button"
            className="suggestion-card"
            key={suggestion.question}
            disabled={disabled}
            onClick={() => onSelect(suggestion.question)}
          >
            <span className={`suggestion-icon is-${suggestion.tone}`}>{suggestion.icon}</span>
            <span className="suggestion-category">{suggestion.category}</span>
            <span className="suggestion-title">{suggestion.title}</span>
            <span className="suggestion-question">{suggestion.question}</span>
            <span className="suggestion-action">
              开始分析 <ArrowRightOutlined />
            </span>
          </button>
        ))}
      </div>
      <div className="welcome-tip">也可以直接输入你的问题，信息越具体，建议越有针对性</div>
    </section>
  );
}
