// 由 pnpm gen:api-routes 生成 (scripts/api/lib/routes.ts), 不要手改。
// 增删 app/api 下的 route.ts 之后重新生成并提交; types/api/__tests__/routes-gen.test.ts 核对它是最新的

import type * as r_admin_appeal from '~/app/api/admin/appeal/route'
import type * as r_admin_comment_full from '~/app/api/admin/comment/full/route'
import type * as r_admin_comment from '~/app/api/admin/comment/route'
import type * as r_admin_comment_shadow_ban from '~/app/api/admin/comment/shadow-ban/route'
import type * as r_admin_creator_approve from '~/app/api/admin/creator/approve/route'
import type * as r_admin_creator_decline from '~/app/api/admin/creator/decline/route'
import type * as r_admin_creator from '~/app/api/admin/creator/route'
import type * as r_admin_feedback_handle from '~/app/api/admin/feedback/handle/route'
import type * as r_admin_feedback from '~/app/api/admin/feedback/route'
import type * as r_admin_galgame from '~/app/api/admin/galgame/route'
import type * as r_admin_log from '~/app/api/admin/log/route'
import type * as r_admin_mail from '~/app/api/admin/mail/route'
import type * as r_admin_moderation_batch from '~/app/api/admin/moderation/batch/route'
import type * as r_admin_moderation_blacklist from '~/app/api/admin/moderation/blacklist/route'
import type * as r_admin_moderation_retry from '~/app/api/admin/moderation/retry/route'
import type * as r_admin_moderation_review from '~/app/api/admin/moderation/review/route'
import type * as r_admin_moderation from '~/app/api/admin/moderation/route'
import type * as r_admin_moderation_stats from '~/app/api/admin/moderation/stats/route'
import type * as r_admin_oidc_reset_secret from '~/app/api/admin/oidc/reset-secret/route'
import type * as r_admin_oidc from '~/app/api/admin/oidc/route'
import type * as r_admin_rating_full from '~/app/api/admin/rating/full/route'
import type * as r_admin_rating from '~/app/api/admin/rating/route'
import type * as r_admin_rating_shadow_ban from '~/app/api/admin/rating/shadow-ban/route'
import type * as r_admin_report_handle_batch from '~/app/api/admin/report/handle/batch/route'
import type * as r_admin_report_handle from '~/app/api/admin/report/handle/route'
import type * as r_admin_report from '~/app/api/admin/report/route'
import type * as r_admin_resource_apply_approve from '~/app/api/admin/resource-apply/approve/route'
import type * as r_admin_resource_apply_decline from '~/app/api/admin/resource-apply/decline/route'
import type * as r_admin_resource_apply from '~/app/api/admin/resource-apply/route'
import type * as r_admin_resource_hidden from '~/app/api/admin/resource/hidden/route'
import type * as r_admin_resource from '~/app/api/admin/resource/route'
import type * as r_admin_setting_dlsite from '~/app/api/admin/setting/dlsite/route'
import type * as r_admin_setting_moderation from '~/app/api/admin/setting/moderation/route'
import type * as r_admin_setting_redirect from '~/app/api/admin/setting/redirect/route'
import type * as r_admin_setting_register from '~/app/api/admin/setting/register/route'
import type * as r_admin_shop_code from '~/app/api/admin/shop/code/route'
import type * as r_admin_shop_offer from '~/app/api/admin/shop/offer/route'
import type * as r_admin_stats from '~/app/api/admin/stats/route'
import type * as r_admin_stats_sum from '~/app/api/admin/stats/sum/route'
import type * as r_admin_user_2fa_disable from '~/app/api/admin/user/2fa/disable/route'
import type * as r_admin_user_deletion from '~/app/api/admin/user/deletion/route'
import type * as r_admin_user from '~/app/api/admin/user/route'
import type * as r_apply from '~/app/api/apply/route'
import type * as r_apply_status from '~/app/api/apply/status/route'
import type * as r_auth_captcha_challenge from '~/app/api/auth/captcha/challenge/route'
import type * as r_auth_captcha_redeem from '~/app/api/auth/captcha/redeem/route'
import type * as r_auth_check_temp_token from '~/app/api/auth/check-temp-token/route'
import type * as r_auth_email_notice_disable from '~/app/api/auth/email-notice/disable/route'
import type * as r_auth_email_notice_one_click from '~/app/api/auth/email-notice/one-click/route'
import type * as r_auth_login from '~/app/api/auth/login/route'
import type * as r_auth_register from '~/app/api/auth/register/route'
import type * as r_auth_send_register_code from '~/app/api/auth/send-register-code/route'
import type * as r_auth_verify_2fa from '~/app/api/auth/verify-2fa/route'
import type * as r_company_all from '~/app/api/company/all/route'
import type * as r_company_galgame from '~/app/api/company/galgame/route'
import type * as r_company from '~/app/api/company/route'
import type * as r_company_search from '~/app/api/company/search/route'
import type * as r_edit_bangumi from '~/app/api/edit/bangumi/route'
import type * as r_edit_dlsite from '~/app/api/edit/dlsite/route'
import type * as r_edit_duplicate from '~/app/api/edit/duplicate/route'
import type * as r_edit from '~/app/api/edit/route'
import type * as r_edit_steam from '~/app/api/edit/steam/route'
import type * as r_edit_vndb_details from '~/app/api/edit/vndb/details/route'
import type * as r_edit_vndb_relation from '~/app/api/edit/vndb/relation/route'
import type * as r_forgot_request from '~/app/api/forgot/request/route'
import type * as r_forgot_reset from '~/app/api/forgot/reset/route'
import type * as r_galgame from '~/app/api/galgame/route'
import type * as r_game_banner from '~/app/api/game/banner/route'
import type * as r_game_comment_like from '~/app/api/game/comment/like/route'
import type * as r_game_comment_markdown from '~/app/api/game/comment/markdown/route'
import type * as r_game_comment_report from '~/app/api/game/comment/report/route'
import type * as r_game_comment from '~/app/api/game/comment/route'
import type * as r_game_favorite from '~/app/api/game/favorite/route'
import type * as r_game_feedback from '~/app/api/game/feedback/route'
import type * as r_game_introduction_company_fetch from '~/app/api/game/introduction/company/fetch/route'
import type * as r_game_introduction_company from '~/app/api/game/introduction/company/route'
import type * as r_game_introduction_tag from '~/app/api/game/introduction/tag/route'
import type * as r_game_moyu from '~/app/api/game/moyu/route'
import type * as r_game_rating_like from '~/app/api/game/rating/like/route'
import type * as r_game_rating_report from '~/app/api/game/rating/report/route'
import type * as r_game_rating from '~/app/api/game/rating/route'
import type * as r_game_resource_download from '~/app/api/game/resource/download/route'
import type * as r_game_resource_like from '~/app/api/game/resource/like/route'
import type * as r_game_resource from '~/app/api/game/resource/route'
import type * as r_game from '~/app/api/game/route'
import type * as r_game_screenshot from '~/app/api/game/screenshot/route'
import type * as r_health from '~/app/api/health/route'
import type * as r_home_random from '~/app/api/home/random/route'
import type * as r_home from '~/app/api/home/route'
import type * as r_message_all from '~/app/api/message/all/route'
import type * as r_message_conversation_id_read from '~/app/api/message/conversation/[id]/read/route'
import type * as r_message_conversation_id_ from '~/app/api/message/conversation/[id]/route'
import type * as r_message_conversation_check from '~/app/api/message/conversation/check/route'
import type * as r_message_conversation from '~/app/api/message/conversation/route'
import type * as r_message_read from '~/app/api/message/read/route'
import type * as r_message from '~/app/api/message/route'
import type * as r_message_unread from '~/app/api/message/unread/route'
import type * as r_resource from '~/app/api/resource/route'
import type * as r_search from '~/app/api/search/route'
import type * as r_search_tag from '~/app/api/search/tag/route'
import type * as r_shop_order from '~/app/api/shop/order/route'
import type * as r_site_config from '~/app/api/site/config/route'
import type * as r_tag_all from '~/app/api/tag/all/route'
import type * as r_tag_galgame from '~/app/api/tag/galgame/route'
import type * as r_tag from '~/app/api/tag/route'
import type * as r_tag_search from '~/app/api/tag/search/route'
import type * as r_upload_complete from '~/app/api/upload/complete/route'
import type * as r_upload_init from '~/app/api/upload/init/route'
import type * as r_upload_resource from '~/app/api/upload/resource/route'
import type * as r_user_appeal from '~/app/api/user/appeal/route'
import type * as r_user_follow_follow from '~/app/api/user/follow/follow/route'
import type * as r_user_follow_follower from '~/app/api/user/follow/follower/route'
import type * as r_user_follow_following from '~/app/api/user/follow/following/route'
import type * as r_user_follow_unfollow from '~/app/api/user/follow/unfollow/route'
import type * as r_user_image from '~/app/api/user/image/route'
import type * as r_user_mention_search from '~/app/api/user/mention/search/route'
import type * as r_user_moemoepoint_ledger from '~/app/api/user/moemoepoint/ledger/route'
import type * as r_user_profile_comment from '~/app/api/user/profile/comment/route'
import type * as r_user_profile_favorite_folder_game from '~/app/api/user/profile/favorite/folder/game/route'
import type * as r_user_profile_favorite_folder from '~/app/api/user/profile/favorite/folder/route'
import type * as r_user_profile_floating from '~/app/api/user/profile/floating/route'
import type * as r_user_profile_rating from '~/app/api/user/profile/rating/route'
import type * as r_user_profile_resource from '~/app/api/user/profile/resource/route'
import type * as r_user_session from '~/app/api/user/session/route'
import type * as r_user_setting_2fa_disable from '~/app/api/user/setting/2fa/disable/route'
import type * as r_user_setting_2fa_enable from '~/app/api/user/setting/2fa/enable/route'
import type * as r_user_setting_2fa_save_secret from '~/app/api/user/setting/2fa/save-secret/route'
import type * as r_user_setting_2fa_status from '~/app/api/user/setting/2fa/status/route'
import type * as r_user_setting_allow_private_message from '~/app/api/user/setting/allow-private-message/route'
import type * as r_user_setting_avatar from '~/app/api/user/setting/avatar/route'
import type * as r_user_setting_bio from '~/app/api/user/setting/bio/route'
import type * as r_user_setting_blocked_tag from '~/app/api/user/setting/blocked-tag/route'
import type * as r_user_setting_email_notice from '~/app/api/user/setting/email-notice/route'
import type * as r_user_setting_email_revert from '~/app/api/user/setting/email/revert/route'
import type * as r_user_setting_email from '~/app/api/user/setting/email/route'
import type * as r_user_setting_moderation_status from '~/app/api/user/setting/moderation-status/route'
import type * as r_user_setting_password from '~/app/api/user/setting/password/route'
import type * as r_user_setting_send_reset_email_code from '~/app/api/user/setting/send-reset-email-code/route'
import type * as r_user_setting_session from '~/app/api/user/setting/session/route'
import type * as r_user_setting_username from '~/app/api/user/setting/username/route'
import type * as r_user_status_check_in from '~/app/api/user/status/check-in/route'
import type * as r_user_status_logout from '~/app/api/user/status/logout/route'

export interface KunApiRouteModules {
  '/admin/appeal': typeof r_admin_appeal
  '/admin/comment/full': typeof r_admin_comment_full
  '/admin/comment': typeof r_admin_comment
  '/admin/comment/shadow-ban': typeof r_admin_comment_shadow_ban
  '/admin/creator/approve': typeof r_admin_creator_approve
  '/admin/creator/decline': typeof r_admin_creator_decline
  '/admin/creator': typeof r_admin_creator
  '/admin/feedback/handle': typeof r_admin_feedback_handle
  '/admin/feedback': typeof r_admin_feedback
  '/admin/galgame': typeof r_admin_galgame
  '/admin/log': typeof r_admin_log
  '/admin/mail': typeof r_admin_mail
  '/admin/moderation/batch': typeof r_admin_moderation_batch
  '/admin/moderation/blacklist': typeof r_admin_moderation_blacklist
  '/admin/moderation/retry': typeof r_admin_moderation_retry
  '/admin/moderation/review': typeof r_admin_moderation_review
  '/admin/moderation': typeof r_admin_moderation
  '/admin/moderation/stats': typeof r_admin_moderation_stats
  '/admin/oidc/reset-secret': typeof r_admin_oidc_reset_secret
  '/admin/oidc': typeof r_admin_oidc
  '/admin/rating/full': typeof r_admin_rating_full
  '/admin/rating': typeof r_admin_rating
  '/admin/rating/shadow-ban': typeof r_admin_rating_shadow_ban
  '/admin/report/handle/batch': typeof r_admin_report_handle_batch
  '/admin/report/handle': typeof r_admin_report_handle
  '/admin/report': typeof r_admin_report
  '/admin/resource-apply/approve': typeof r_admin_resource_apply_approve
  '/admin/resource-apply/decline': typeof r_admin_resource_apply_decline
  '/admin/resource-apply': typeof r_admin_resource_apply
  '/admin/resource/hidden': typeof r_admin_resource_hidden
  '/admin/resource': typeof r_admin_resource
  '/admin/setting/dlsite': typeof r_admin_setting_dlsite
  '/admin/setting/moderation': typeof r_admin_setting_moderation
  '/admin/setting/redirect': typeof r_admin_setting_redirect
  '/admin/setting/register': typeof r_admin_setting_register
  '/admin/shop/code': typeof r_admin_shop_code
  '/admin/shop/offer': typeof r_admin_shop_offer
  '/admin/stats': typeof r_admin_stats
  '/admin/stats/sum': typeof r_admin_stats_sum
  '/admin/user/2fa/disable': typeof r_admin_user_2fa_disable
  '/admin/user/deletion': typeof r_admin_user_deletion
  '/admin/user': typeof r_admin_user
  '/apply': typeof r_apply
  '/apply/status': typeof r_apply_status
  '/auth/captcha/challenge': typeof r_auth_captcha_challenge
  '/auth/captcha/redeem': typeof r_auth_captcha_redeem
  '/auth/check-temp-token': typeof r_auth_check_temp_token
  '/auth/email-notice/disable': typeof r_auth_email_notice_disable
  '/auth/email-notice/one-click': typeof r_auth_email_notice_one_click
  '/auth/login': typeof r_auth_login
  '/auth/register': typeof r_auth_register
  '/auth/send-register-code': typeof r_auth_send_register_code
  '/auth/verify-2fa': typeof r_auth_verify_2fa
  '/company/all': typeof r_company_all
  '/company/galgame': typeof r_company_galgame
  '/company': typeof r_company
  '/company/search': typeof r_company_search
  '/edit/bangumi': typeof r_edit_bangumi
  '/edit/dlsite': typeof r_edit_dlsite
  '/edit/duplicate': typeof r_edit_duplicate
  '/edit': typeof r_edit
  '/edit/steam': typeof r_edit_steam
  '/edit/vndb/details': typeof r_edit_vndb_details
  '/edit/vndb/relation': typeof r_edit_vndb_relation
  '/forgot/request': typeof r_forgot_request
  '/forgot/reset': typeof r_forgot_reset
  '/galgame': typeof r_galgame
  '/game/banner': typeof r_game_banner
  '/game/comment/like': typeof r_game_comment_like
  '/game/comment/markdown': typeof r_game_comment_markdown
  '/game/comment/report': typeof r_game_comment_report
  '/game/comment': typeof r_game_comment
  '/game/favorite': typeof r_game_favorite
  '/game/feedback': typeof r_game_feedback
  '/game/introduction/company/fetch': typeof r_game_introduction_company_fetch
  '/game/introduction/company': typeof r_game_introduction_company
  '/game/introduction/tag': typeof r_game_introduction_tag
  '/game/moyu': typeof r_game_moyu
  '/game/rating/like': typeof r_game_rating_like
  '/game/rating/report': typeof r_game_rating_report
  '/game/rating': typeof r_game_rating
  '/game/resource/download': typeof r_game_resource_download
  '/game/resource/like': typeof r_game_resource_like
  '/game/resource': typeof r_game_resource
  '/game': typeof r_game
  '/game/screenshot': typeof r_game_screenshot
  '/health': typeof r_health
  '/home/random': typeof r_home_random
  '/home': typeof r_home
  '/message/all': typeof r_message_all
  '/message/conversation/[id]/read': typeof r_message_conversation_id_read
  '/message/conversation/[id]': typeof r_message_conversation_id_
  '/message/conversation/check': typeof r_message_conversation_check
  '/message/conversation': typeof r_message_conversation
  '/message/read': typeof r_message_read
  '/message': typeof r_message
  '/message/unread': typeof r_message_unread
  '/resource': typeof r_resource
  '/search': typeof r_search
  '/search/tag': typeof r_search_tag
  '/shop/order': typeof r_shop_order
  '/site/config': typeof r_site_config
  '/tag/all': typeof r_tag_all
  '/tag/galgame': typeof r_tag_galgame
  '/tag': typeof r_tag
  '/tag/search': typeof r_tag_search
  '/upload/complete': typeof r_upload_complete
  '/upload/init': typeof r_upload_init
  '/upload/resource': typeof r_upload_resource
  '/user/appeal': typeof r_user_appeal
  '/user/follow/follow': typeof r_user_follow_follow
  '/user/follow/follower': typeof r_user_follow_follower
  '/user/follow/following': typeof r_user_follow_following
  '/user/follow/unfollow': typeof r_user_follow_unfollow
  '/user/image': typeof r_user_image
  '/user/mention/search': typeof r_user_mention_search
  '/user/moemoepoint/ledger': typeof r_user_moemoepoint_ledger
  '/user/profile/comment': typeof r_user_profile_comment
  '/user/profile/favorite/folder/game': typeof r_user_profile_favorite_folder_game
  '/user/profile/favorite/folder': typeof r_user_profile_favorite_folder
  '/user/profile/floating': typeof r_user_profile_floating
  '/user/profile/rating': typeof r_user_profile_rating
  '/user/profile/resource': typeof r_user_profile_resource
  '/user/session': typeof r_user_session
  '/user/setting/2fa/disable': typeof r_user_setting_2fa_disable
  '/user/setting/2fa/enable': typeof r_user_setting_2fa_enable
  '/user/setting/2fa/save-secret': typeof r_user_setting_2fa_save_secret
  '/user/setting/2fa/status': typeof r_user_setting_2fa_status
  '/user/setting/allow-private-message': typeof r_user_setting_allow_private_message
  '/user/setting/avatar': typeof r_user_setting_avatar
  '/user/setting/bio': typeof r_user_setting_bio
  '/user/setting/blocked-tag': typeof r_user_setting_blocked_tag
  '/user/setting/email-notice': typeof r_user_setting_email_notice
  '/user/setting/email/revert': typeof r_user_setting_email_revert
  '/user/setting/email': typeof r_user_setting_email
  '/user/setting/moderation-status': typeof r_user_setting_moderation_status
  '/user/setting/password': typeof r_user_setting_password
  '/user/setting/send-reset-email-code': typeof r_user_setting_send_reset_email_code
  '/user/setting/session': typeof r_user_setting_session
  '/user/setting/username': typeof r_user_setting_username
  '/user/status/check-in': typeof r_user_status_check_in
  '/user/status/logout': typeof r_user_status_logout
}
